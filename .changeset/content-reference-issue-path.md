---
"@pitlane/content": patch
---

A value that is not an id, inside `s.object()` or `s.array()`, now fails `c.reference()` with the path to the property it sits under, such as `author` or `tags.1`. The path came back empty, so a parse error named the collection but not the field.
