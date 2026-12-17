---
"@pitlane/crawler": patch
---

`crawl()` now rejects a starting path that is not written the way the crawler resolves it before it sends the first request, with an error that names the path: one without a leading `/`, or with a query string, a fragment, a dot segment, or a percent-escape that decodes. Previously `paths: ["about"]` requested the root page and yielded it as `about/index.html`, and `paths: ["/../x"]` yielded a `filepath` outside the output directory.
