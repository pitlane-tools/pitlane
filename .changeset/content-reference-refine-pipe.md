---
"@pitlane/content": patch
---

`refine()` and `pipe()` on the schema `c.reference()` returns now run their checks, failing with the same issues and error map messages as `remix/data-schema`'s own schemas. They used to return the reference unchanged, so a chained check never ran.
