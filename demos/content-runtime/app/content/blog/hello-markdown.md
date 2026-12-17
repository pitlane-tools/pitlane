---
title: Plain Markdown
summary: A .md post, rendered as HTML.
publishedOn: 2026-02-03
author: ada
---

# Plain Markdown

This file is `.md`. It has no expressions and no components, so it renders to
an HTML string on either host.

## Where its headings come from

Prebuilt, `vite-plugin-satteri` turns a `.md` body into an HTML string and
nothing else, so `contentLayer()` measures its headings during the build. This
page lists the same headings under the Vite demo as under the runtime demo.
