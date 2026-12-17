---
"@pitlane/vite-plugin-remix": patch
---

Prerendering through the project's preview server now always requests the preview server itself. Before, a crawled path starting with `//`, such as one a link like `/x/..//other.host/page` resolves to, was read as another host, so the build fetched that server and wrote its response into the output.
