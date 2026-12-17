# @pitlane/assets

Framework-neutral asset resolution for server-rendered apps built with Vite or another bundler.

A server-rendered page has to name its browser entry script, its stylesheets, `modulepreload` hints, and the chunks of the islands it hydrates. Those URLs differ between `vite dev` and a production build. This package resolves source paths such as `app/entry.browser.ts` to the URLs the current dev server or build produced, through a resolver you construct from a manifest. The runtime imports no framework and no bundler. Its methods match the asset server from `remix/assets`, so it can be passed to Remix's `render({ assets })`. React, Preact, Vue, and plain HTML renderers use the returned strings directly.

```sh
npm install @pitlane/assets
```

Requires Node `^20.19.0 || >=22.12.0`. Install it as a runtime dependency, since application code imports the resolver. `vite` 8.1 or newer is an optional peer dependency, needed only for `@pitlane/assets/vite-plugin`.

| Entry point                   | Contents                                                         |
| ----------------------------- | ---------------------------------------------------------------- |
| `@pitlane/assets`             | `createAssetResolver`, `renderImportMap`, and the manifest types |
| `@pitlane/assets/manifest`    | The manifest a build integration supplies                        |
| `@pitlane/assets/build`       | `createAssetManifest`, for integrations with other bundlers      |
| `@pitlane/assets/vite-plugin` | `assets()`, the Vite integration                                 |

## Usage

Add the plugin to your Vite config, with a server environment whose build input is your server entry:

```ts
// vite.config.ts
import { assets } from "@pitlane/assets/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
    plugins: [assets()],
    environments: {
        client: { build: { outDir: "dist/client" } },
        ssr: {
            build: {
                outDir: "dist/server",
                rolldownOptions: { input: "app/entry.server.ts" },
            },
        },
    },
});
```

`assets()` needs that server environment: a build runs it before the client, because server code names the browser entries. Vite creates no `ssr` environment for a build unless the config declares one, so without it `vite build` stops with an error naming the missing environment. A server that builds in an environment with another name goes in `assets({ serverEnvironments })`. Separate output directories keep the client build from emptying the server's.

Construct the resolver once, from the manifest the plugin supplies, in a module your server entry imports:

```ts
// app/assets.ts
import { createAssetResolver } from "@pitlane/assets";
import manifest from "@pitlane/assets/manifest";

export let assets = createAssetResolver(manifest);

export let scriptEntry = await assets.getScriptEntry("app/entry.browser.ts");
export let stylesheets = await assets.getStylesheets("app/entry.server.ts");
```

`scriptEntry` is `{ href, preloads, importMap }`: the entry's URL, its chunk and static JavaScript dependencies for `modulepreload` links, and the client import map. Under `vite dev`, `href` is the dev URL, `preloads` is empty, and the map is `{ imports: {} }`.

Keys are paths from the project root. `./app/x.ts`, `/app/x.ts`, `file:app/x.ts`, and `app/x.ts#Export` all name `app/x.ts`, and a module outside the root keeps its leading `../`. A string literal passed to a resolver's `getScriptEntry` or `getHref` in server code registers that module as a browser input: a script entry for `getScriptEntry`, an emitted asset for `getHref`. The receiver must be the result of `createAssetResolver()` imported from `@pitlane/assets` or `pitlane/assets`, a top-level variable holding one, or such a variable copied, imported, renamed, re-exported (including through `export *`), or default-exported from another module. Each such name must be declared only once in its module. A namespace import, a function parameter, `this`, another object's same-named method, a same-named function from another module, or a resolver imported from a dependency Vite externalizes registers nothing. List computed paths, and keys called through those receivers, in `assets({ include: [...] })`.

| Method | Returns |
| --- | --- |
| `getScriptEntry(key)` | `{ href, preloads, importMap }` for a browser entry |
| `getHref(key)` | The URL of a browser entry, stylesheet, or other asset |
| `getPreloads(key \| key[])` | `modulepreload` URLs for scripts, and the URL of an explicitly requested stylesheet |
| `getStylesheets(key \| key[])` | Stylesheets the modules need, from the client graph and the current server graph |
| `getImportMap(key \| key[])` | The complete client import map |

Looking up a module's stylesheets never compiles it for the browser, so `getStylesheets("app/entry.server.ts")` is safe for server code.

## Chunk import maps

Off by default. `assets({ chunkImportMap: true })` enables Vite's chunk import maps for the client build, so a dependency's new hash changes one map entry instead of every importing chunk. Deliver the map before any `modulepreload` link or module script. `renderImportMap({ value, nonce })` returns it as a `<script type="importmap">` string, with every `<` escaped so the map cannot close the element, or `""` when the map is empty:

```ts
import { renderImportMap } from "@pitlane/assets";

let html = renderImportMap({ value: scriptEntry.importMap });
```

The option requires browser support for import maps and `import.meta.resolve`, and cannot be combined with Vite's `experimental.renderBuiltUrl`.

## Without Vite

As published, `@pitlane/assets/manifest` exports `{ mode: "unavailable" }`. A resolver built from it constructs normally and rejects every lookup with instructions for supplying a manifest, so tests and type checkers can import your `app/assets.ts`.

Other bundlers produce a manifest with `createAssetManifest(build)` from `@pitlane/assets/build`. It takes a normalized description of the emitted chunks, their modules, static and dynamic imports, and stylesheets, and computes preloads, stylesheet lists, and public URLs:

```ts
import { createAssetResolver } from "@pitlane/assets";
import { createAssetManifest } from "@pitlane/assets/build";

let manifest = createAssetManifest({
    base: "/",
    environments: {
        client: {
            role: "client",
            chunks: {
                main: {
                    file: "assets/main-a1.js",
                    modules: ["src/main.ts"],
                    imports: [],
                    dynamicImports: [],
                    stylesheets: ["assets/main-b2.css"],
                },
            },
            entries: { "src/main.ts": "main" },
            assets: {},
        },
    },
});

let assets = createAssetResolver(manifest);
await assets.getScriptEntry("src/main.ts");
// { href: "/assets/main-a1.js", preloads: ["/assets/main-a1.js"], importMap: { imports: {} } }
```

## Documentation

- [Asset resolution](https://pitlane.tools/guides/assets): resolver methods, source keys, registration, Remix and non-Remix documents, chunk import maps, and errors.
- [Manifest integrations](https://pitlane.tools/guides/asset-build): the `createAssetManifest` input model for integration authors.

## License

MIT
