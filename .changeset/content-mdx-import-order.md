---
"@pitlane/content": patch
---

An MDX body rendered at runtime now imports the modules of its separate `import` blocks in the order the document writes them. It imported them last block first, so a module imported for its side effects ran after one written below it, unlike the same document compiled by the build.
