---
"@pitlane/content": patch
---

`hotContent()` now does nothing on a host with no global `process`, as documented, instead of throwing a `ReferenceError` before it reached its check for `remix/node-hmr`.
