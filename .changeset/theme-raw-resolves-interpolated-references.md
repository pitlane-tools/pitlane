---
"@pitlane/theme": patch
---

The `raw()` resolver now follows a token reference interpolated into a larger value, such as a shadow, a transition, or a `lightDark()` argument, so a shadow written as `` `0 1px 2px ${base.color.white}` `` resolves to `0 1px 2px #fff`. Before, the result kept the `var(--color-white)` indirection.
