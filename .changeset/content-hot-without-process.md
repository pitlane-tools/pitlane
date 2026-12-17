---
"@pitlane/content": patch
---

`hotContent()` now does nothing on a host with no global `process`, or one whose `process` has no `env`, as documented. It used to throw before it reached its check for `remix/node-hmr`.
