---
"@pitlane/theme": patch
---

The error `fromDTCG()` throws for a cycle it meets while resolving a token's type now reads `Reference cycle: color.a → color.b → color.a`, the same message `createTheme()` uses, and names only the tokens on the cycle. Before, it read `Alias cycle:` and also listed the token that led into the cycle.
