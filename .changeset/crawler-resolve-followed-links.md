---
"@pitlane/crawler": patch
---

`crawl()` now resolves a followed link's `href` against its page under the URL standard's rules before queueing it, so a result's `pathname` and `filepath` no longer carry dot segments, a fragment, or a query string. Before, `/../../escape` was written outside the output directory, `/about#team` rendered `/about` a second time, and `/search?q=a` became a directory named `search?q=a`. Percent-escapes are now decoded wherever the decoded path still names the same page, so `/über` and `/%C3%BCber` are one path written to `über/index.html`, and a link that resolves to another host is skipped.
