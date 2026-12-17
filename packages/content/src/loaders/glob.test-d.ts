import type { CompileOptions, HastPluginEntry } from "satteri";

import { defineMdastPlugin } from "satteri";
import { describe, expectTypeOf, it } from "vitest";

import { glob } from "./glob.ts";

/** Stands in for a plugin package, such as `satteri-expressive-code`. */
declare function highlighter(): HastPluginEntry;

declare let production: boolean;

describe("glob's satteri option", () => {
    it("accepts the plugin list the content guide passes", () => {
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            base: "app/content/blog",
            satteri: { hastPlugins: [highlighter()] },
        });
    });

    it("accepts a plugin left out with false, null, or undefined, as Sätteri does", () => {
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            satteri: {
                mdastPlugins: [null, undefined],
                hastPlugins: [production && highlighter()],
            },
        });
    });

    it("rejects a plugin that is not an object or a function", () => {
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            satteri: {
                // @ts-expect-error A plugin is a definition or a factory, never its name.
                mdastPlugins: ["misspelled-plugin"],
            },
        });
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            satteri: {
                // @ts-expect-error `true` does not leave a plugin out; only `false` does.
                hastPlugins: [true],
            },
        });
    });

    it("accepts feature toggles and a plugin written with Sätteri's helper", () => {
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            satteri: {
                features: { math: true, gfm: { footnotes: false } },
                mdastPlugins: [
                    defineMdastPlugin({
                        name: "spy",
                        heading(node, context) {
                            context.textContent(node);
                        },
                    }),
                ],
            },
        });
    });

    it("accepts options already typed as Sätteri's CompileOptions", () => {
        expectTypeOf<CompileOptions>().toExtend<
            NonNullable<Parameters<typeof glob>[0]["satteri"]>
        >();
    });

    it("keeps Sätteri's own checking for options written to satisfy CompileOptions", () => {
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            satteri: {
                features: { math: true },
                mdastPlugins: [
                    {
                        name: "spy",
                        heading(node, context) {
                            context.textContent(node);
                        },
                    },
                ],
            } satisfies CompileOptions,
        });
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            satteri: {
                // @ts-expect-error Sätteri has no `maht` feature.
                features: { maht: true },
            } satisfies CompileOptions,
        });
    });
});
