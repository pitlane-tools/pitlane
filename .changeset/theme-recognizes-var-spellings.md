---
"@pitlane/theme": patch
---

A token reference written as `var(--color-white, red)`, `var( --color-white )`, or `VAR(--color-white)` now counts as a reference: `raw()` resolves it, `createTheme()` refuses a cycle through it, and `select()` refuses a projection that drops or replaces the token it names. Before, only the exact `var(--color-white)` spelling was recognized, and `raw()` resolved a reference inside a fallback of a `var()` the theme does not declare, which now stays as written.
