import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { preview } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PLUGIN = join(import.meta.dirname, "../../src/index.ts");

let root: string;

beforeAll(async () => {
    // Valid in a directory name, but syntax in a URL: `#` starts a fragment
    // and `%41` is an escape for "A".
    root = await mkdtemp(join(tmpdir(), "pitlane preview #1 %41-"));
    await mkdir(join(root, "dist/ssr"), { recursive: true });
    await writeFile(join(root, "package.json"), `{ "type": "module" }\n`);
    // A config file, as in a real project: Vite loads it, and the plugin with
    // it, in Node itself rather than in the test runner's module runner.
    await writeFile(
        join(root, "vite.config.ts"),
        `import { remix } from ${JSON.stringify(PLUGIN)};\n` +
            `export default { plugins: [remix()] };\n`,
    );
    // Preview only imports the built entry, so a hand-written one stands in
    // for a build.
    await writeFile(
        join(root, "dist/ssr/index.js"),
        `export default { fetch: () => new Response("built entry") };\n`,
    );
});

afterAll(async () => {
    await rm(root, { recursive: true, force: true });
});

describe("preview server", () => {
    it("serves the built entry of a project whose path holds # and %", async () => {
        let server = await preview({
            root,
            logLevel: "error",
            preview: { host: "127.0.0.1", port: 0 },
        });

        try {
            let response = await fetch(new URL("/", server.resolvedUrls!.local[0]));
            expect(await response.text()).toBe("built entry");
        } finally {
            await server.close();
        }
    });
});
