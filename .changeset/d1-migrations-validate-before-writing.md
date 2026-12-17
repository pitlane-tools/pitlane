---
"@pitlane/data-table-d1": patch
---

`generateD1Migrations()` now checks every migration for an empty `up` before it writes anything. Previously an empty migration late in the list stopped the run after earlier files had already been overwritten, leaving the output directory half regenerated; a run that throws now leaves it as it was.
