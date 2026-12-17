---
"@pitlane/crawler": patch
---

`crawl()` now rejects a `concurrency` that is not a positive integer before it sends the first request, with an error that names the option. Previously `0`, a negative number, or `NaN` left the crawl pending forever, and a fraction or `Infinity` was accepted.
