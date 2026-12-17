---
"@pitlane/vite-plugin-remix": patch
---

`remix()` now leaves a build input alone when the app sets it under Vite 8's native `rolldownOptions` key, as it already did under `rollupOptions`. Before, an app's own server input there got `app/entry.server` added beside it, and with chunk import maps off its client input was replaced by `app/entry.browser`.
