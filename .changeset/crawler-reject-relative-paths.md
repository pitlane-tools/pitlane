---
"@pitlane/crawler": patch
---

`crawl()` now rejects a starting path that does not begin with `/` before it sends the first request, with an error that names the path. Previously `paths: ["about"]` requested the root page and yielded it as `about/index.html`.
