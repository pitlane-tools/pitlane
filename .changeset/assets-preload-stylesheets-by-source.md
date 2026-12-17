---
"@pitlane/assets": patch
---

`getPreloads()` now recognizes a requested stylesheet by its source file, such as `app/styles.css`, `app/theme.scss`, or a CSS module, and returns its emitted URL whatever that URL's filename. It used to require the emitted URL to end in `.css`, so a stylesheet emitted under another filename pattern was looked up as a script and rejected with a "found no module" error.
