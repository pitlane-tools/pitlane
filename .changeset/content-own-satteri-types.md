---
"@pitlane/content": minor
---

The published types no longer name `satteri`: `glob()`'s `satteri` option is the Pitlane-owned `SatteriOptions`, and `headings()` and `rawStyles()` return `MdastPlugin` and `HastPlugin`, so a Sätteri release no longer changes this package's API. Plugins from packages, `CompileOptions` values, and `vite-plugin-satteri` setups compile unchanged, but a plugin object written inline in `glob({ satteri })` no longer has its visitor parameters typed, so wrap it in Sätteri's `defineMdastPlugin()` or `defineHastPlugin()`.
