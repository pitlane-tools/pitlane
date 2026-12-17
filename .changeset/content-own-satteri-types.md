---
"@pitlane/content": minor
---

The published types no longer name `satteri`: `glob()`'s `satteri` option is the Pitlane-owned `SatteriOptions`, and `headings()` and `rawStyles()` return `MdastPlugin` and `HastPlugin`, so a Sätteri release no longer changes this package's API. Plugins from packages, `CompileOptions` values, and `vite-plugin-satteri` setups compile unchanged, but `glob({ satteri })` now checks less: a plugin object written inline there no longer has its visitor parameters typed, and a misspelled feature such as `maht` or a malformed plugin definition is no longer caught. Write the options as `{ … } satisfies CompileOptions`, importing `CompileOptions` from `satteri`, to keep both. A Sätteri compile whose only plugins are `headings()` and `rawStyles()` is now typed as returning its result synchronously, as it always did at runtime, so a type-aware linter may flag an `await` on it as needless.
