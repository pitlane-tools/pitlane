---
"@pitlane/content": patch
---

A live collection whose `loadCollection()` returns one id twice now rejects `getCollection()` with the same duplicate-id error a cached collection throws, naming the collection and the id. It returned both entries, and `getEntry()` could reach only one of them.
