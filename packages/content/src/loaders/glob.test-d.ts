import type { CompileOptions, HastPluginEntry } from "satteri";

import { defineMdastPlugin } from "satteri";
import { describe, expectTypeOf, it } from "vitest";

import { glob } from "./glob.ts";

/** Stands in for a plugin package, such as `satteri-expressive-code`. */
declare function highlighter(): HastPluginEntry;

describe("glob's satteri option", () => {
    it("accepts the plugin list the content guide passes", () => {
        expectTypeOf(glob).toBeCallableWith({
            pattern: "**/*.md",
            base: "app/content/blog",
            satteri: { hastPlugins: [highlighter()] },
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
});
