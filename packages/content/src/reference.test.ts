import * as s from "remix/data-schema";
import { describe, expect, it } from "vitest";

import type { Reference } from "./types.ts";

import { createContent } from "./content.ts";
import { reference } from "./reference.ts";

/** The same reference built from `remix/data-schema`'s own schemas: how a chain on one should fail. */
function nativeReference<C extends string>(collection: C) {
    return s.string().transform((id): Reference<C> => ({ collection, id }));
}

/** Every field `remix/data-schema` hands an error map, so a difference in any of them shows. */
let errorMap: s.ErrorMap = context =>
    [
        context.code,
        context.defaultMessage,
        JSON.stringify(context.path),
        JSON.stringify(context.values),
        JSON.stringify(context.input),
        context.locale,
    ].join("|");

describe("reference", () => {
    it("accepts a string id and outputs a reference object", () => {
        expect(s.parse(reference("authors"), "ada")).toEqual({
            collection: "authors",
            id: "ada",
        });
    });

    it("names the collection when handed something that is not an id", () => {
        let result = s.parseSafe(reference("authors"), 7);
        if (result.success) throw new Error("expected validation to fail");

        expect(result.issues.map(issue => issue.message)).toEqual([
            'Expected a reference id for collection "authors"',
        ]);
    });

    it("reports a value that is not an id at the property it sits under", () => {
        let schema = s.object({ author: reference("authors"), tags: s.array(reference("tags")) });

        expect(s.parseSafe(schema, { author: 7, tags: ["rust", 3] })).toEqual({
            success: false,
            issues: [
                { message: 'Expected a reference id for collection "authors"', path: ["author"] },
                { message: 'Expected a reference id for collection "tags"', path: ["tags", 1] },
            ],
        });
    });

    it("composes inside object, array, and optional like any other schema", () => {
        let schema = s.object({
            author: reference("authors"),
            tags: s.array(reference("tags")),
            editor: s.optional(reference("authors")),
        });

        expect(s.parse(schema, { author: "ada", tags: ["rust", "wasm"] })).toEqual({
            author: { collection: "authors", id: "ada" },
            tags: [
                { collection: "tags", id: "rust" },
                { collection: "tags", id: "wasm" },
            ],
            editor: undefined,
        });
    });

    it("runs a refine predicate, failing with its message", () => {
        let author = reference("authors").refine(value => value.id !== "", "Author required");

        expect(s.parse(author, "ada")).toEqual({ collection: "authors", id: "ada" });
        expect(s.parseSafe(author, "")).toEqual({
            success: false,
            issues: [{ message: "Author required" }],
        });
    });

    it("reports a failed refine at the property the reference sits under", () => {
        let schema = s.object({
            author: reference("authors").refine(value => value.id !== "", "Author required"),
        });

        expect(s.parseSafe(schema, { author: "" })).toEqual({
            success: false,
            issues: [{ message: "Author required", path: ["author"] }],
        });
    });

    it("runs piped checks in order, failing with the first that rejects", () => {
        let author = reference("authors").pipe(
            { check: value => value.id !== "", message: "Author required" },
            { check: value => value.id !== "nobody", message: "Author unknown" },
        );

        expect(s.parse(author, "ada")).toEqual({ collection: "authors", id: "ada" });
        expect(s.parseSafe(author, "")).toEqual({
            success: false,
            issues: [{ message: "Author required" }],
        });
        expect(s.parseSafe(author, "nobody")).toEqual({
            success: false,
            issues: [{ message: "Author unknown" }],
        });
    });

    it("fails a refine or pipe the way remix/data-schema's own schemas do", () => {
        let known = (value: Reference<"authors">) => value.id !== "nobody";
        let coded = {
            check: known,
            code: "reference.unknown",
            message: "Unknown",
            values: { id: 1 },
        };
        let pairs = [
            [reference("authors").refine(known), nativeReference("authors").refine(known)],
            [
                reference("authors").pipe({ check: known }),
                nativeReference("authors").pipe({ check: known }),
            ],
            [reference("authors").pipe(coded), nativeReference("authors").pipe(coded)],
        ] as const;
        let parses = [
            undefined,
            { errorMap, locale: "fr" },
            { libraryOptions: { errorMap, locale: "fr" } },
        ];

        for (let [ours, theirs] of pairs) {
            for (let options of parses) {
                expect(s.parseSafe(ours, "nobody", options)).toEqual(
                    s.parseSafe(theirs, "nobody", options),
                );
                expect(s.parseSafe(s.array(ours), ["ada", "nobody"], options)).toEqual(
                    s.parseSafe(s.array(theirs), ["ada", "nobody"], options),
                );
            }
        }
    });

    it("types an entry's reference to the collection it names", async () => {
        let content = createContent(c => ({
            blog: c.collection({
                loader: { name: "empty", load() {} },
                schema: s.object({ author: c.reference("authors") }),
            }),
            authors: c.collection({
                loader: { name: "empty", load() {} },
                schema: s.object({ name: s.string() }),
            }),
            tags: c.collection({
                loader: { name: "empty", load() {} },
                schema: s.object({ label: s.string() }),
            }),
        }));
        let author: Reference<"authors"> = { collection: "authors", id: "ada" };

        await content.authors.getEntry(author);
        // @ts-expect-error a reference into `authors` is not a `tags` id.
        await content.tags.getEntry(author);
    });

    it("does not verify that the target entry exists", async () => {
        let content = createContent(c => ({
            blog: c.collection({
                loader: {
                    name: "memory",
                    async load(context) {
                        context.store.set({
                            id: "hello",
                            data: await context.parseData({
                                id: "hello",
                                data: { author: "nobody" },
                            }),
                        });
                    },
                },
                schema: s.object({ author: c.reference("authors") }),
            }),
            authors: c.collection({
                loader: { name: "empty", load() {} },
                schema: s.object({ name: s.string() }),
            }),
        }));

        let post = await content.blog.getEntry("hello");

        expect(post?.data.author).toEqual({ collection: "authors", id: "nobody" });
        expect(await content.authors.getEntry(post!.data.author)).toBeUndefined();
    });
});
