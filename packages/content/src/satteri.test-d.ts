import type { HastPluginEntry, MdastPluginEntry, PluginFactoryContext } from "satteri";

import { markdownToHtml, mdxToJs } from "satteri";
import { satteri } from "vite-plugin-satteri";
import { describe, expectTypeOf, it } from "vitest";

import { headings, rawStyles } from "./satteri.ts";

describe("the Sätteri plugins", () => {
    it("register with vite-plugin-satteri the way the content guide configures it", () => {
        expectTypeOf(satteri).toBeCallableWith({
            mdx: { jsxImportSource: "remix/component" },
            mdastPlugins: [headings()],
            hastPlugins: [rawStyles()],
        });
    });

    it("pass straight to Sätteri's compilers", () => {
        expectTypeOf(markdownToHtml).toBeCallableWith("# Title", {
            mdastPlugins: [headings()],
            hastPlugins: [rawStyles()],
        });
        expectTypeOf(mdxToJs).toBeCallableWith("# Title", {
            jsxImportSource: "remix/component",
            mdastPlugins: [headings()],
            hastPlugins: [rawStyles()],
        });
    });

    it("are factories Sätteri can call with its own plugin context", () => {
        // Any function passes for a plugin definition, because Sätteri's
        // definitions are all optional visitors plus a `name` every function
        // has, so the factory signature is what has to be checked.
        expectTypeOf(headings()).toExtend<(context: PluginFactoryContext) => MdastPluginEntry>();
        expectTypeOf(rawStyles()).toExtend<(context: PluginFactoryContext) => HastPluginEntry>();
    });
});
