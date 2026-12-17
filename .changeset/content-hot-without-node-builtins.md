---
"@pitlane/content": patch
---

`@pitlane/content/hot` now loads on a host without Node's built-in modules, such as a Cloudflare Worker without `nodejs_compat`, and `hotContent()` does nothing there as documented. The module imported `node:path` at load time, so importing it failed before `hotContent()` could run.
