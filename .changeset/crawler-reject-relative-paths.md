---
"@pitlane/crawler": patch
---

`crawl()` now rejects a starting path that could name another page or leave the output directory before it sends the first request, with an error that names the path: one without a leading `/`, or with a query string, a fragment, a backslash, a control character, or a dot segment in any spelling. Previously `paths: ["about"]` requested the root page and yielded it as `about/index.html`, and `paths: ["/../x"]` yielded a `filepath` outside the output directory. A percent-encoded starting path is still accepted and is now crawled under its decoded form, so `/caf%C3%A9` and a link to `/café` are one page written to `café/index.html`.
