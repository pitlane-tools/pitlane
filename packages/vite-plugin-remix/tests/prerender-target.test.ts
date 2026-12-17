import type { AddressInfo } from "node:net";
import type { ResolvedConfig } from "vite";

import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { openTarget } from "../src/prerender-target.ts";

describe("prerendering through the preview server", () => {
    it("sends a path that starts with // to the preview server, not the host it names", async () => {
        let root = await mkdtemp(join(tmpdir(), "prerender-target-"));
        // A bundle Node cannot import, so prerendering falls back to `vite preview`.
        await mkdir(join(root, "dist/ssr"), { recursive: true });
        await writeFile(join(root, "dist/ssr/index.js"), 'import "cloudflare:workers";\n');

        let elsewhere = 0;
        let other = createServer((_, response) => {
            elsewhere++;
            response.end("elsewhere");
        });
        other.listen(0, "127.0.0.1");
        await once(other, "listening");
        let { port } = other.address() as AddressInfo;

        let ssrConfig = { root, configFile: false, build: { outDir: "dist/ssr" } };
        let target = await openTarget(ssrConfig as unknown as ResolvedConfig);
        try {
            expect(target.viaPreviewServer).toBe(true);

            let response = await target.fetch(
                new Request(`http://localhost//127.0.0.1:${port}/steal`),
            );
            await response.body?.cancel();

            expect(elsewhere).toBe(0);
        } finally {
            await target.close();
            other.close();
            await rm(root, { recursive: true, force: true });
        }
    });
});
