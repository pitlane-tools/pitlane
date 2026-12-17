---
"@pitlane/content": patch
---

A `LiveLoader` whose `loadCollection()` or `loadEntry()` throws before returning a promise now fails the read with the collection named in the error, the same as one that returns a rejected promise. The error used to reach the caller without that context.
