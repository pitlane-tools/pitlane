# content-vite

`@pitlane/content` with a bundler: `contentLayer()` resolves the collections during the build and inlines them, and `vite-plugin-satteri` compiles the Markdown bodies into the bundle.

```sh
pnpm --filter pitlane-content-vite-demo run dev       # dev server
pnpm --filter pitlane-content-vite-demo run build
pnpm --filter pitlane-content-vite-demo run preview
```

The scripts run `vite`. The workspace resolves every `vite` to the same version, so the dev server and `@pitlane/vite-plugin-remix` share one copy of Vite. The build path is the one worth seeing here.

Pair it with [`../content-runtime`](../content-runtime), which serves the same collections with no bundler at all. The two demos exist to be compared:

```sh
diff demos/content-vite/app/content.ts demos/content-runtime/app/content.ts
```

That diff is empty. Adding a host edits the Vite config; it never edits a collection.

To see that the content really is in the bundle, delete the source files and serve it again:

```sh
mv demos/content-vite/app/content /tmp/content-hidden
pnpm --filter pitlane-content-vite-demo run preview   # every page still renders
mv /tmp/content-hidden demos/content-vite/app/content
```

`/blog/hello-markdown` lists the same headings on both hosts. `vite-plugin-satteri` compiles a `.md` body to an HTML string with nowhere to put a heading list, so `contentLayer()` measures each `.md` entry's headings during the build, the way the runtime measures them when it renders.
