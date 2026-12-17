---
"@pitlane/theme": patch
---

A theme whose only `lightDark()` value is in a mode override now declares `color-scheme: light dark` on `:root`, as it already did for a base token. Before, the declaration was missing, so that override kept its light color on a dark system.
