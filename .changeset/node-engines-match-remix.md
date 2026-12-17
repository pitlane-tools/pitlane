---
"@pitlane/crawler": patch
"@pitlane/data-table-d1": patch
"@pitlane/theme": patch
"@pitlane/vite-plugin-remix": patch
---

The Node requirement now matches Remix 3. These packages need `remix` as a peer, and every Remix 3 release requires Node 24.3 or later, but their `engines` field advertised Node `^20.19.0 || >=22.12.0`, versions Remix 3 does not support. They now declare `>=24.3.0`.
