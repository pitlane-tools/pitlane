# Upstream: `@mdx-js/content-mapper` assumes a React-style JSX runtime

Draft bug report for [mdx-js/mdx-analyzer](https://github.com/mdx-js/mdx-analyzer/issues), written to be filed by hand. Everything from "Title" to "Suggested fixes" is the report; ["Our workaround"](#our-workaround) at the end is Pitlane-local and should not be pasted upstream.

## Title

`@mdx-js/content-mapper`: every document fails to typecheck with a JSX runtime that declares `JSX` globally, such as Remix 3

## Versions

`@mdx-js/content-mapper@0.1.1`, `tsrs@7.1.0-rc.5` (TypeScript 7.1.1-rc), `remix@3.3.0` (`@remix-run/component@1.3.0`), Node 26.

## Describe the bug

With `"jsxImportSource": "remix/component"`, the virtual code the mapper produces has two errors in every document, and the first of them makes every Markdown element in the document an error as well.

1. `jsPrefix` writes `/** @import { JSX } from 'remix/component/jsx-runtime' */`. Remix's JSX runtime exports `jsx`, `jsxs`, `jsxDEV`, and `Fragment`, and declares the `JSX` namespace globally, as TypeScript's classic JSX lookup allows. The import fails, so `JSX.IntrinsicElements` in the `_components` spread is unresolved and every Markdown element (`_components.h1`, `_components.code`, …) is reported as a missing property:

    ```text
    page.mdx(3,15): error TS2724: '"remix/component/jsx-runtime"' has no exported member named 'JSX'. Did you mean 'jsx'?
      This location is in virtual code produced by the content mapper '@mdx-js/content-mapper@0.1.1' and has no corresponding location in the original file.
    page.mdx(1,1): error TS2339: Property '#' does not exist on type '{ props: { readonly components?: {} | undefined; }; }'.
    page.mdx(3,6): error TS2339: Property '**' does not exist on type '{ props: { readonly components?: {} | undefined; }; }'.
    ```

2. `MDXContent` always renders `<_createMdxContent {...props} />`. Remix's `JSX.ElementType` accepts only components of the form `(handle) => render`, so the element is rejected at a location with no source mapping:

    ```text
    page.mdx(53,6): error TS2786: '_createMdxContent' cannot be used as a JSX component.
      Its type '(props: { readonly components?: {} | undefined; }) => JSX.Element' is not a valid JSX element type.
    ```

    Compiled MDX only renders `_createMdxContent` as an element inside a layout. Without one it calls the function: `return MDXLayout ? <MDXLayout {...props}><_createMdxContent {...props} /></MDXLayout> : _createMdxContent(props)`.

The MDX language server (`@mdx-js/language-server@0.6.4`) did not show either: its prefix relied on the `@jsxImportSource` pragma rather than importing `JSX`, and Volar drops diagnostics at unmapped positions, which TypeScript 7.1 reports.

## Reproduction

```jsonc
// tsconfig.json
{
    "compilerOptions": {
        "allowJs": true,
        "jsx": "react-jsx",
        "jsxImportSource": "remix/component",
        "module": "preserve",
        "noEmit": true,
        "strict": true,
    },
    "contentMappers": [{ "package": "@mdx-js/content-mapper", "options": { "checkMdx": true } }],
    "include": ["*.mdx"],
}
```

```mdx
# Hello

Some **bold** text.
```

With a `package.json` of `{ "type": "module" }`, run `npm install remix@3.3.0 @mdx-js/content-mapper@0.1.1 tsrs@7.1.0-rc.5`, then `npx tsrs --runExternalCode`. It prints both errors above.

## Suggested fixes

1. Reference `JSX` without importing it when the runtime does not export it, or leave the namespace to TypeScript's own lookup, which already prefers the runtime's export and falls back to the global namespace.
2. Mirror the compiled output: emit `_createMdxContent(props)` when the document has no layout, and render it as an element only inside `MDXLayout`.

## Our workaround

`patches/@mdx-js__content-mapper@0.1.1.patch`, registered in `pnpm-workspace.yaml`, makes both changes: it drops the `@import { JSX }` line, so the virtual code uses Remix's global `JSX`, and it emits `_createMdxContent(props)` when a document has no layout. Pitlane's documentation uses no MDX layouts. Delete the patch once a mapper release handles both.
