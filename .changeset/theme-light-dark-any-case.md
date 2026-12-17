---
"@pitlane/theme": patch
---

A `light-dark()` written in another case, such as `LIGHT-DARK(#fff, #000)`, now makes a theme declare `color-scheme: light dark` like the lowercase spelling does, and `light-dark(` text inside a quoted string or a CSS comment no longer does.
