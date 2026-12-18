import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["**/*.test.ts"],
        // The public types are part of the contract, so `*.test-d.ts` runs too.
        typecheck: {
            enabled: true,
            checker: "tsrs",
            tsconfig: "tsconfig.json",
        },
        // tests/ boots real in-process Vite builds and dev servers. Give each
        // file its own forked child and keep files sequential so watchers,
        // temp directories, and cwd never interleave.
        pool: "forks",
        isolate: true,
        fileParallelism: false,
        testTimeout: 60_000,
        hookTimeout: 60_000,
    },
});
