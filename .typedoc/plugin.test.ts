import type { TestContext } from "node:test";
import type { TypeDocOptions } from "typedoc";
import type { PluginOptions } from "typedoc-plugin-markdown";

import fc from "fast-check";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Application } from "typedoc";
import ts from "typescript";

import type { ReferenceEntry } from "./lib/manifest.ts";

import { defaultImportName } from "./lib/theme.ts";

let fixture = path.join(import.meta.dirname, "fixtures", "reexports");
let entryPoints = ["index", "loaders", "hot"].map(name => path.join(fixture, "src", `${name}.ts`));

function temporaryRoot(t: TestContext): string {
    let root = mkdtempSync(path.join(tmpdir(), "pitlane-typedoc-"));
    t.after(() => rmSync(root, { force: true, recursive: true }));
    return root;
}

// Mirrors one `docs:api` run: `out` is the package's directory under
// docs/app/content/api, from which the generator derives the site root and URL prefix.
async function generate(
    root: string,
    name: string,
    overrides: Partial<TypeDocOptions & PluginOptions> = {},
): Promise<void> {
    let app = await Application.bootstrapWithPlugins({
        options: path.join(fixture, "typedoc.json"),
        out: path.join(root, "docs", "app", "content", "api", name),
        logLevel: "Warn",
        ...overrides,
    });
    let project = await app.convert();
    assert.ok(project, "fixture converts");
    await app.generateOutputs(project);
}

function pages(root: string, name = "pkg"): string[] {
    let packageRoot = path.join(root, "docs", "app", "content", "api", name);
    return readdirSync(packageRoot, { encoding: "utf8", recursive: true })
        .filter(file => file.endsWith(".md"))
        .sort((left, right) => left.localeCompare(right));
}

function read(root: string, page: string, name = "pkg"): string {
    let file = path.join(root, "docs", "app", "content", "api", name, page);
    assert.ok(existsSync(file), `${page} is generated`);
    return readFileSync(file, "utf8");
}

function manifest(root: string): ReferenceEntry[] {
    let file = path.join(root, "docs", ".generated", "reference.json");
    assert.ok(existsSync(file), "docs/.generated/reference.json is generated");
    return JSON.parse(readFileSync(file, "utf8"));
}

function withoutCompatibilityAnchors(markdown: string): string {
    return markdown.replace(/<a id="[^"]*"><\/a>/g, "");
}

/** Whether `name` is one identifier that strict code with `await` reserved, as a module is, can bind. */
function isModuleBinding(name: string): boolean {
    if (!/^[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*$/u.test(name)) return false;
    try {
        // The engine is the authority on which names a module can bind.
        // oxlint-disable-next-line typescript/no-implied-eval
        new Function(`"use strict"; return async () => { let ${name}; };`);
        return true;
    } catch {
        return false;
    }
}

test("proposal.0004: every top-level export gets one page at <module>/<kind>/<name>", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    assert.deepEqual(pages(root), [
        "class/Widget.md",
        "function/define.md",
        "function/render.md",
        "hot.md",
        "hot/interface/FileEvent.md",
        "hot/interface/Reference.md",
        "index.md",
        "interface/ContentBuilder.md",
        "interface/PrintStyles.md",
        "interface/Reference.md",
        "interface/Styles.md",
        "loaders.md",
        "loaders/function/load.md",
        "loaders/variable/make.md",
    ]);
});

test("proposal.0004: a declaration re-exported by several modules has one page listing every import path", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let page = read(root, "class/Widget.md");
    assert.match(page, /^import \{ Widget \} from "@fixture\/pkg";$/m);
    assert.match(page, /^import \{ Gadget \} from "@fixture\/pkg\/loaders";$/m);
    assert.match(page, /^import \{ Widget \} from "@fixture\/pkg\/loaders";$/m);
    assert.match(
        read(root, "interface/Reference.md"),
        /^import type \{ Reference \} from "@fixture\/pkg";$/m,
    );
});

test("proposal.0004: a declaration defined by a public module stays there when the root re-exports it", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let page = read(root, "hot/interface/FileEvent.md");
    assert.match(page, /^import type \{ FileEvent \} from "@fixture\/pkg\/hot";$/m);
    assert.match(page, /^import type \{ FileEvent \} from "@fixture\/pkg";$/m);
    assert.match(
        read(root, "index.md"),
        /\[FileEvent\]\(\/package\/pkg\/hot\/interface\/FileEvent\)/,
    );
    let entry = manifest(root).find(page => page.title === "FileEvent");
    assert.equal(entry!.url, "/package/pkg/hot/interface/FileEvent");
    assert.equal(entry!.module, "@fixture/pkg/hot");
    assert.deepEqual(entry!.aliases, [{ module: "@fixture/pkg", name: "FileEvent" }]);
});

test("proposal.0004: module overviews link every export and alias to the canonical page", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    assert.match(read(root, "index.md"), /\[Widget\]\(\/package\/pkg\/class\/Widget\)/);
    let loaders = read(root, "loaders.md");
    assert.match(loaders, /^# @fixture\/pkg\/loaders$/m);
    assert.match(loaders, /\[Widget\]\(\/package\/pkg\/class\/Widget\)/);
    assert.match(loaders, /\[Gadget\]\(\/package\/pkg\/class\/Widget\)/);
    assert.match(loaders, /\[load\]\(\/package\/pkg\/loaders\/function\/load\)/);
});

test("proposal.0004: module overviews keep old fragment ids beside the new destination", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let index = read(root, "index.md");
    // The old root page slugged ContentBuilder.reference() first, so the
    // Reference interface historically sat at #reference-1.
    assert.match(
        index,
        /<a id="reference-1"><\/a>[^\n]*\[Reference\]\(\/package\/pkg\/interface\/Reference\)/,
    );
    assert.match(
        index,
        /<a id="reference"><\/a>[^\n]*\[ContentBuilder\]\(\/package\/pkg\/interface\/ContentBuilder\)/,
    );
    assert.match(
        index,
        /<a id="render-1"><\/a>[^\n]*\[render\]\(\/package\/pkg\/function\/render\)/,
    );
    assert.match(index, /<a id="render"><\/a>[^\n]*\[Widget\]\(\/package\/pkg\/class\/Widget\)/);
    assert.match(
        read(root, "loaders.md"),
        /<a id="gadget"><\/a>[^\n]*\[Gadget\]\(\/package\/pkg\/class\/Widget\)/,
    );
    assert.match(
        read(root, "hot.md"),
        /<a id="reference"><\/a>[^\n]*\[Reference\]\(\/package\/pkg\/hot\/interface\/Reference\)/,
    );
});

test("proposal.0004: legacy nested option fragments reach their containing symbol", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let overview = read(root, "loaders.md");
    assert.match(overview, /<a id="loaders"><\/a>/);
    for (let anchor of ["options", "entry", "rules"]) {
        assert.match(
            overview,
            new RegExp(
                `<a id="${anchor}"></a>[^\\n]*\\[load\\]\\(/package/pkg/loaders/function/load\\)`,
            ),
        );
    }
    assert.match(
        read(root, "index.md"),
        /<a id="href"><\/a>[^\n]*\[ContentBuilder\]\(\/package\/pkg\/interface\/ContentBuilder\)/,
    );
});

test("proposal.0004: signatures link to the canonical page of the referenced declaration", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    assert.match(
        read(root, "interface/ContentBuilder.md"),
        /\[`Reference`\]\(\/package\/pkg\/interface\/Reference\)/,
    );
    assert.match(
        read(root, "loaders/function/load.md"),
        /\[`Widget`\]\(\/package\/pkg\/class\/Widget\)/,
    );
});

test("proposal.0004: overloads of one function share its page", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let page = read(root, "function/render.md");
    assert.match(page, /^# render$/m);
    assert.match(page, /Renders a value as text\.[\s\S]*Renders a number as text\./);
});

test("proposal.0004: reference.json has one document per canonical page with module, kind, source and aliases", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let entries = manifest(root);
    let urls = entries.map(entry => entry.url);
    assert.equal(new Set(urls).size, urls.length, "canonical document URLs are unique");
    assert.deepEqual(
        entries.filter(entry => entry.kind === "module").map(entry => [entry.url, entry.title]),
        [
            ["/package/pkg/", "@fixture/pkg"],
            ["/package/pkg/hot", "@fixture/pkg/hot"],
            ["/package/pkg/loaders", "@fixture/pkg/loaders"],
        ],
    );
    assert.deepEqual(
        entries
            .filter(entry => entry.title === "Reference")
            .map(entry => [entry.url, entry.module, entry.kind]),
        [
            ["/package/pkg/hot/interface/Reference", "@fixture/pkg/hot", "interface"],
            ["/package/pkg/interface/Reference", "@fixture/pkg", "interface"],
        ],
    );
    assert.equal(
        entries.some(entry => entry.title === "Gadget"),
        false,
        "aliases add no documents",
    );
    let widget = entries.find(entry => entry.url === "/package/pkg/class/Widget");
    assert.equal(widget!.title, "Widget");
    assert.equal(widget!.kind, "class");
    assert.equal(widget!.module, "@fixture/pkg");
    assert.equal(widget!.description, "A widget declared once and exported by two public modules.");
    assert.equal(widget!.sourcePath, "docs/app/content/api/pkg/class/Widget.md");
    assert.ok(
        existsSync(path.join(root, widget!.sourcePath)),
        "sourcePath resolves from the repository root",
    );
    assert.deepEqual(widget!.aliases, [
        { module: "@fixture/pkg/loaders", name: "Gadget" },
        { module: "@fixture/pkg/loaders", name: "Widget" },
    ]);
});

test("proposal.0004: for any entry point order, pages and manifest are identical", async t => {
    let reference = temporaryRoot(t);
    await generate(reference, "pkg");
    let expectedPages = pages(reference);
    let expectedManifest = manifest(reference);
    await fc.assert(
        fc.asyncProperty(
            fc.shuffledSubarray(entryPoints, { minLength: entryPoints.length }),
            async order => {
                let root = temporaryRoot(t);
                await generate(root, "pkg", { entryPoints: order });
                assert.deepEqual(pages(root), expectedPages);
                assert.deepEqual(manifest(root), expectedManifest);
                for (let page of expectedPages) {
                    assert.equal(
                        withoutCompatibilityAnchors(read(root, page)),
                        withoutCompatibilityAnchors(read(reference, page)),
                        page,
                    );
                }
            },
        ),
        { numRuns: 12 },
    );
});

test("proposal.0004: reference.json accumulates packages across runs and drops a package's stale entries", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    await generate(root, "other", {
        entryModule: "@fixture/other",
        entryPoints: entryPoints.slice(2),
    });
    let urls = manifest(root).map(page => page.url);
    assert.ok(urls.includes("/package/pkg/class/Widget"));
    assert.deepEqual(
        urls.filter(url => url.startsWith("/package/other")),
        [
            "/package/other/",
            "/package/other/interface/FileEvent",
            "/package/other/interface/Reference",
        ],
    );

    await generate(root, "pkg", { entryPoints: entryPoints.slice(0, 1) });
    urls = manifest(root).map(page => page.url);
    assert.ok(!urls.includes("/package/pkg/loaders"));
    assert.ok(urls.includes("/package/pkg/class/Widget"));
    assert.ok(urls.includes("/package/other/interface/Reference"));
});

test("a default export's page imports it by default, under its module's last path segment in camel case", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg", {
        entryPoints: entryPoints.concat(path.join(fixture, "src", "style-sheet.ts")),
    });
    let page = read(root, "style-sheet/variable/default.md");
    assert.match(page, /^import styleSheet from "@fixture\/pkg\/style-sheet";$/m);
    assert.doesNotMatch(page, /\{ default \}/);
});

test("a default import's name is prefixed with an underscore when its module's last segment is not a bindable identifier", () => {
    assert.equal(defaultImportName("@fixture/pkg/class"), "_class");
    assert.equal(defaultImportName("@fixture/pkg/default"), "_default");
    assert.equal(defaultImportName("@fixture/pkg/123"), "_123");
    assert.equal(defaultImportName("@fixture/pkg/style-sheet"), "styleSheet");
});

test("for any module's last segment, a default import's name is a bindable identifier", () => {
    let keywords = Array.from(
        { length: ts.SyntaxKind.LastKeyword - ts.SyntaxKind.FirstKeyword + 1 },
        (_, index) => ts.tokenToString(ts.SyntaxKind.FirstKeyword + index)!,
    );
    let assertBindable = (segment: string) => {
        let name = defaultImportName(`@fixture/pkg/${segment}`);
        assert.ok(isModuleBinding(name), `${segment} → ${name}`);
    };
    for (let word of [...keywords, "eval", "arguments"]) assertBindable(word);
    fc.assert(fc.property(fc.stringMatching(/^[\w$.~-]{1,12}$/), assertBindable), {
        seed: 1350,
    });
});

test("a function-typed parameter shows each callback parameter's type, linked", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    assert.match(
        read(root, "function/define.md"),
        /\(`c`: \[`ContentBuilder`\]\(\/package\/pkg\/interface\/ContentBuilder\)\) => `T`/,
    );
    assert.match(
        read(root, "loaders/function/load.md"),
        /\(`widget`: \[`Widget`\]\(\/package\/pkg\/class\/Widget\)\) => `string`/,
    );
});

test("a variable's page shows its declared type, never the implementation it is assigned", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let page = read(root, "loaders/variable/make.md");
    assert.doesNotMatch(page, /makeWidget/);
    assert.match(page, /^const make: \(name(: string)?\) => Widget;$/m);
});

test("members inherited from a summarized base are counted, not listed", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg", {
        summarizeInheritedFrom: ["Passthrough"],
    } as Partial<TypeDocOptions>);
    let page = read(root, "interface/Styles.md");
    assert.match(page, /^### gap\?$/m, "members of other bases stay listed");
    assert.doesNotMatch(page, /^### (display|position)\?$/m);
    assert.match(
        page,
        /2 more properties are inherited from `Passthrough` and not listed individually\./,
    );
});

test("without the option, inherited members are listed", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let page = read(root, "interface/Styles.md");
    assert.match(page, /^### display\?$/m);
    assert.doesNotMatch(page, /not listed individually/);
});

test("a hierarchy lists each base and each derived interface on its own line", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let list = (page: string, heading: string) =>
        page
            .match(new RegExp(`^## ${heading}\\n\\n((?:- .*\\n?)+)`, "m"))?.[1]
            .trimEnd()
            .split("\n");
    let styles = read(root, "interface/Styles.md");
    assert.deepEqual(list(styles, "Extends"), ["- `Passthrough`", "- `Mapped`"]);
    assert.deepEqual(list(styles, "Extended by"), [
        "- [`PrintStyles`](/package/pkg/interface/PrintStyles)",
    ]);
    let print = read(root, "interface/PrintStyles.md");
    assert.deepEqual(list(print, "Extends"), ["- [`Styles`](/package/pkg/interface/Styles)"]);
});

test("a module overview's own headings are not repeated as compatibility anchors", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg");
    let overview = read(root, "loaders.md");
    assert.match(overview, /^## See$/m);
    assert.match(overview, /\[Loaders guide\]\(https:\/\/example\.com\/guides\/loaders\)/);
    assert.doesNotMatch(overview, /<a id="see"><\/a>/);
});

test("ambient module declarations are documented on their module's page, not as pages of their own", async t => {
    let root = temporaryRoot(t);
    await generate(root, "pkg", {
        entryPoints: ["index", "loaders", "hot"]
            .map(name => path.join(fixture, "src", `${name}.ts`))
            .concat(path.join(fixture, "src", "ambient.d.ts")),
    });
    assert.ok(!pages(root).some(page => page.startsWith("ambient/")), pages(root).join(", "));
    let overview = read(root, "ambient.md");
    assert.match(overview, /^# @fixture\/pkg\/ambient$/m);
    assert.match(overview, /Ambient declarations an app opts into/);
    assert.match(overview, /^### `"\*\?raw"`$/m);
    assert.match(overview, /The file's text\./);
    assert.match(overview, /^### `"fixture:dev"`$/m);
    assert.match(overview, /Probe/);
    assert.match(overview, /Renders nothing\./);
});
