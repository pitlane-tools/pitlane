---
"@pitlane/vite-plugin-remix": patch
---

`vite preview` now serves the built server entry of a project whose path contains `#` or `%`. It used to read part of such a path as URL syntax, look for the entry in the wrong place, and fall back to serving static files only.
