---
"@pitlane/theme": patch
---

A reference cycle now makes `createTheme()` throw `ThemeError` before any CSS is produced, including a cycle between DTCG tokens that each declare their own `$type`, one that runs through a reference inside a value such as `lightDark()`, and one that a mode override closes, whose message names the mode. Before, the cyclic custom properties reached the stylesheet and only a later `raw()` call reported a cycle among base values.
