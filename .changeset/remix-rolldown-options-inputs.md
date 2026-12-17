---
"@pitlane/vite-plugin-remix": patch
---

`remix()` now leaves an app's own build input alone under `rolldownOptions` as well as `rollupOptions`, whether it is set for one environment or at the top level of `build`, which every environment inherits. Before, an input under `rolldownOptions`, or a top-level input under either key, could get `app/entry.server` added beside it in the server build and be replaced by `app/entry.browser` in the client build.
