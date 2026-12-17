---
"@pitlane/theme": patch
---

A `select()` projection that keeps a token referencing `color.white` but gives the path `color.white` a different value now throws `ThemeError`, as a projection that drops `color.white` already did. Before, the kept reference silently resolved to the new value.
