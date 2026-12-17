import type { Handle, RemixElement } from "remix/component";

import { createElement, unsafeHTML } from "remix/component";
import { parse } from "remix/data-schema";

import type { AnyToken, TokenType, UntypedToken } from "./brands.ts";
import type { SchemaNode } from "./schema.ts";
import type { SerializeContext } from "./serialize.ts";
import type { Entry } from "./tokens.ts";
import type {
    DeepMerge,
    Merged,
    ResolvedInit,
    ScaleFn,
    ThemeInit,
    ThemeMode,
    Tokens,
    TokenTree,
} from "./types.ts";

import { functionCalls, mentionedVarNames, replaceVarReferences } from "./css-text.ts";
import { isTokenSchema } from "./schema.ts";
import { serializeValue } from "./serialize.ts";
import {
    assertNoStringReference,
    collectTokens,
    kebabSegment,
    referenceTarget,
    ThemeError,
} from "./tokens.ts";
import { composeSchema } from "./validate.ts";

/**
 * Props for the {@link ThemeComponent}. `nonce` sets the `nonce`
 * attribute on the emitted `<style>` element for Content Security
 * Policy setups.
 */
export type ThemeProps = {
    nonce?: string;
};

/**
 * The `<Theme />` component {@link createTheme} returns. Render it
 * once near the document root to install the custom properties.
 *
 * It is an ordinary component with one extra property, `$theme`,
 * holding the init it was compiled from, so a published theme can be
 * handed straight back to {@link createTheme}.
 */
export interface ThemeComponent<T> {
    (handle: Handle<ThemeProps>): () => RemixElement;
    readonly $theme: T;
}

/**
 * The object {@link createTheme} returns: the typed token accessor,
 * the `raw` resolver, the `<Theme />` component, and the two
 * derivation methods.
 */
export interface ThemeResult<T> {
    /**
     * The compiled CSS text `<Theme />` installs. Exposed for tests
     * and for a build step that emits it as an asset.
     *
     * @internal
     */
    readonly cssText: string;
    /**
     * A typed mirror of the token tree whose leaves are branded
     * `var()` reference strings. A `s.scale()` leaf is callable.
     */
    readonly token: TokenTree<T>;
    /**
     * Resolves a token reference to its concrete base value, following
     * references to the end. A reference interpolated into a larger value,
     * such as a shadow or a `lightDark()` argument, resolves too, and a
     * `var()` with a fallback resolves to the token it names. A `var()` naming
     * a custom property this theme does not declare stays as written, fallback
     * included.
     *
     * @param ref - A token reference minted by this theme
     * @returns The serialized base value
     * @throws ThemeError when the reference was not minted here
     */
    raw(ref: AnyToken | UntypedToken): string;
    /** The component that installs the custom properties. */
    readonly Theme: ThemeComponent<T>;
    /**
     * Deep-merges a patch onto this theme and returns a new one. A
     * leaf replaces wholesale; every other node recurses.
     *
     * The callback form receives this theme's accessor, so a patch can
     * reference what it extends.
     *
     * @param patch - The tokens and schema to merge, or a callback returning
     * them: a {@link ThemePatch} whose `schema` and `tokens` types are kept
     * exactly. `schema` is optional when the patch only adds tokens to
     * namespaces the theme already types. `modes` may override any token of
     * the merged tree, including tokens the patch itself does not declare.
     * @returns A new theme
     * @throws ThemeError when the patch holds no `tokens` group
     */
    extend<const schema extends object, const tokens extends object>(
        patch:
            | ExtendPatch<T, schema, tokens>
            | ((base: TokenTree<T>) => ExtendPatch<T, schema, tokens>),
    ): ThemeResult<Merged<T, { schema: schema; tokens: tokens }>>;
    /**
     * Replaces this theme with a projection of it. The callback
     * receives this theme's accessor; every value in the projection is
     * a reference into it, and the new path decides the new custom
     * property name, so a projection may also reshape and rename.
     *
     * A selected token that references another keeps naming that token's
     * custom property, so the projection must keep the referenced token
     * under its original path.
     *
     * @param projection - A callback returning the schema and tokens to keep
     * @returns A new theme
     * @throws ThemeError when the projection holds no `tokens` group
     * @throws ThemeError when a selected token references a token the
     * projection drops, or whose path the projection gives a different value
     */
    select<const P extends ThemeInit>(projection: (base: TokenTree<T>) => P): ThemeResult<P>;
}

const REF_RE = /^var\((--[a-z0-9-]+)\)$/;

/**
 * An `extend` patch. Its modes are checked against the merged token tree rather
 * than the patch's own, because a layer whose only job is to override a base
 * token in a mode declares no tokens of its own.
 */
type ExtendPatch<T, schema, tokens> = {
    schema?: schema;
    tokens: tokens;
    modes?: Record<
        string,
        ThemeMode<T extends { tokens: infer base } ? DeepMerge<base, tokens> : tokens>
    >;
};

/**
 * Compiles a theme from a schema tree and the token tree it describes.
 *
 * Values are the CSS they become: a color is any CSS color, a
 * dimension is any CSS length, and a composite is the shorthand text.
 * The schema names each token's type, which is what the accessor's
 * compile-time brands are read from and what `css()` enforces.
 *
 * A reference to another token is a property access on the layer below,
 * so it needs an {@link ThemeResult.extend} layer. The accessor leaf is
 * already a `var()` string, which keeps its indirection in the emitted
 * CSS so a mode override cascades through it. There is no string syntax
 * for a reference; a leftover `"{a.b.c}"` raises {@link ThemeError}.
 *
 * All validation and serialization happen eagerly: a malformed theme
 * throws at module load rather than emitting broken CSS. Bad values
 * raise `ValidationError` from `remix/data-schema`, carrying one issue
 * per bad token with its path. Structural problems raise
 * {@link ThemeError}.
 *
 * @param init - The schema, tokens, and modes, or a `<Theme />` to re-derive from
 * @returns The {@link ThemeResult}
 * @throws ThemeError on a structural failure
 * @throws ValidationError on one or more invalid values
 *
 * @see {@link ThemeInit} for the accepted shape.
 * @see {@link https://pitlane.tools/guides/theme#define-a-theme | Theme guide: Define a theme}
 *
 * @example
 * ```ts
 * import { createTheme } from "@pitlane/theme";
 * import * as s from "@pitlane/theme/schema";
 *
 * export let { token: t, raw, Theme } = createTheme({
 *     schema: { color: s.color(), spacing: s.scale() },
 *     tokens: { color: { white: "#fff" }, spacing: "0.25rem" },
 * }).extend(base => ({
 *     schema: { color: s.color() },
 *     tokens: { color: { page: base.color.white } },
 * }));
 *
 * t.color.page; // "var(--color-page)"
 * raw(t.color.page); // "#fff"
 * t.spacing(4); // "calc(var(--spacing) * 4)"
 * ```
 */
export function createTheme<const schema extends object, const tokens extends object>(init: {
    schema: schema;
    tokens: tokens;
    modes?: Record<string, ThemeMode<tokens>>;
}): ThemeResult<{ schema: schema; tokens: tokens }>;
export function createTheme<T>(theme: ThemeComponent<T>): ThemeResult<T>;
export function createTheme(
    input: ThemeComponent<unknown> | ThemeInit,
): ThemeResult<{ schema: object; tokens: object }> {
    let init = (typeof input === "function" ? input.$theme : input) as ResolvedInit;
    assertTokensGroup(init, "createTheme()", "createTheme({ schema: { … }, tokens: { … } })");
    return compile(init);
}

function compile<T>(init: ResolvedInit): ThemeResult<T> {
    // One pass over the whole tree, so every bad value is reported at once.
    parse(composeSchema(init.tokens, init.schema), init.tokens, { abortEarly: false });

    let entries = collectTokens(init.tokens, init.schema as unknown as SchemaNode);
    let byKey = new Map(entries.map(entry => [entry.key, entry]));
    let byVarName = new Map(entries.map(entry => [entry.varName, entry]));
    let ctx = referenceContext(byKey);

    let declarations = entries.map(entry => [entry.varName, declare(entry, ctx)] as const);
    let declared = new Map(declarations);
    assertNoReferenceCycles(declared, byVarName);
    let modes = modeOverrides(init.modes, byKey, ctx);
    for (let { name, overrides } of modes) {
        assertNoReferenceCycles(new Map([...declared, ...overrides]), byVarName, name);
    }
    let cssText = buildCssText(declarations, modes);

    return {
        cssText,
        token: buildAccessor(entries) as TokenTree<T>,
        Theme: createThemeComponent(cssText, init) as ThemeComponent<T>,
        raw(ref) {
            let varName = REF_RE.exec(ref)?.[1];
            if (varName === undefined || !declared.has(varName)) {
                throw new ThemeError(`"${ref}" was not minted by this theme`);
            }
            return resolveRaw(varName, declared);
        },
        extend(patch) {
            let accessor = buildAccessor(entries) as never;
            let next = (typeof patch === "function" ? patch(accessor) : patch) as ResolvedInit;
            assertTokensGroup(
                next,
                "extend()",
                ".extend(base => ({ schema: { … }, tokens: { … } }))",
            );
            return compile({
                schema: mergeDeep(init.schema, next.schema ?? {}) as ResolvedInit["schema"],
                tokens: mergeDeep(init.tokens, next.tokens) as Tokens,
                modes: { ...init.modes, ...next.modes },
            });
        },
        select(projection) {
            let next = projection(buildAccessor(entries) as never) as ResolvedInit;
            assertTokensGroup(
                next,
                "select()",
                ".select(base => ({ schema: { … }, tokens: { … } }))",
            );
            let projected = reroot(next.tokens, byVarName) as Tokens;
            assertReferencesKept(next.tokens, projected, byVarName);
            return compile({
                schema: next.schema,
                tokens: projected,
                modes: next.modes,
            });
        },
    } as ThemeResult<T>;
}

function referenceContext(byKey: Map<string, Entry>): SerializeContext {
    return {
        varRefFor(key, from, expected) {
            let target = byKey.get(key);
            if (target === undefined) {
                throw new ThemeError(`"${from}" references unknown token "${key}"`);
            }
            if (target.kind === "untyped") {
                throw new ThemeError(`"${from}" references untyped token "${key}"`);
            }
            let type = target.kind === "scale" ? "dimension" : target.type;
            if (type !== expected) {
                throw new ThemeError(
                    `"${from}" references "${key}" of type "${type}" where "${expected}" is required`,
                );
            }
            return `var(${target.varName})`;
        },
    };
}

function declare(entry: Entry, ctx: SerializeContext): string {
    if (entry.kind === "untyped") return entry.value;
    if (entry.kind === "scale") return serializeValue("dimension", entry.value, ctx, entry.key);
    if (entry.aliasOf !== undefined) return ctx.varRefFor(entry.aliasOf, entry.key, entry.type);
    return serializeValue(entry.type, entry.value, ctx, entry.key);
}

/**
 * A reference cycle has no value: the cascade makes every custom property on
 * it invalid. A cycle can run through a reference inside a larger value, such
 * as a `light-dark()` argument, as well as through a whole-value alias. A mode
 * is checked with its overrides in place of the base values they replace,
 * because that is what the cascade resolves while the mode applies.
 */
function assertNoReferenceCycles(
    declared: Map<string, string>,
    byVarName: Map<string, Entry>,
    mode?: string,
): void {
    let acyclic = new Set<string>();
    let visit = (varName: string, chain: readonly string[]): void => {
        if (acyclic.has(varName)) return;
        let start = chain.indexOf(varName);
        if (start !== -1) {
            let cycle = [...chain.slice(start), varName].map(name => byVarName.get(name)!.key);
            let scope = mode === undefined ? "" : ` in mode "${mode}"`;
            throw new ThemeError(`Reference cycle${scope}: ${cycle.join(" → ")}`);
        }
        for (let next of mentionedVarNames(declared.get(varName))) {
            if (declared.has(next)) visit(next, [...chain, varName]);
        }
        acyclic.add(varName);
    };
    for (let varName of declared.keys()) visit(varName, []);
}

/**
 * A schema tree, a patch, a projection, and a mode all carry their token tree
 * under a `tokens` key, and leaving the wrapper off is a plausible mistake:
 * 0.2.0 took a bare document, and the wrapper is what the 0.3.0 migration
 * teaches for modes. Without this the bare tree reaches the compiler, where it
 * fails as `Object.entries(undefined)` from inside a bundled chunk.
 */
function assertTokensGroup(node: unknown, label: string, example: string): void {
    if (!isPlainRecord(node) || !("tokens" in node)) {
        throw new ThemeError(`${label} is missing its "tokens" group: ${example}`);
    }
    if (!isPlainRecord(node.tokens)) {
        throw new ThemeError(`${label} has a "tokens" that is not a group`);
    }
}

/** A mode that overrides at least one token, with the declarations it emits. */
interface ModeOverrides {
    name: string;
    mode: ThemeMode<Tokens>;
    overrides: Array<readonly [string, string]>;
}

function modeOverrides(
    modes: Record<string, ThemeMode<Tokens>> | undefined,
    byKey: Map<string, Entry>,
    ctx: SerializeContext,
): ModeOverrides[] {
    if (modes === undefined) return [];
    let out: ModeOverrides[] = [];
    for (let [name, mode] of Object.entries(modes)) {
        assertTokensGroup(mode, `Mode "${name}"`, `modes: { ${name}: { tokens: { … } } }`);
        let overrides: Array<readonly [string, string]> = [];
        walkMode(mode.tokens, [], name, byKey, ctx, overrides);
        if (overrides.length > 0) out.push({ name, mode, overrides });
    }
    return out;
}

function modeBlocks(modes: readonly ModeOverrides[]): string[] {
    let selectorBlocks: string[] = [];
    let mediaBlocks: string[] = [];

    for (let { name, mode, overrides } of modes) {
        if (mode.selector !== undefined) {
            let lines = overrides.map(([varName, value]) => `    ${varName}: ${value};`);
            selectorBlocks.push(`${mode.selector} {\n${lines.join("\n")}\n}`);
        }
        let media = mode.media ?? `(prefers-color-scheme: ${name})`;
        let lines = overrides.map(([varName, value]) => `        ${varName}: ${value};`);
        mediaBlocks.push(`@media ${media} {\n    :root {\n${lines.join("\n")}\n    }\n}`);
    }

    // The selector block comes first only for readability. An attribute
    // selector is (0,2,0) against (0,1,0) for `:root` inside a media query, so
    // specificity is what makes an explicit choice beat the OS preference.
    return [...selectorBlocks, ...mediaBlocks];
}

function walkMode(
    node: unknown,
    path: readonly string[],
    mode: string,
    byKey: Map<string, Entry>,
    ctx: SerializeContext,
    out: Array<readonly [string, string]>,
): void {
    if (typeof node !== "object" || node === null || Array.isArray(node)) {
        throw new ThemeError(`Mode "${mode}" override at "${path.join(".")}" is not a group`);
    }
    for (let [key, value] of Object.entries(node)) {
        let childPath = [...path, key];
        let childKey = childPath.join(".");
        let entry = byKey.get(childKey);

        if (entry === undefined) {
            if (typeof value === "object" && value !== null && !Array.isArray(value)) {
                walkMode(value, childPath, mode, byKey, ctx, out);
                continue;
            }
            throw new ThemeError(`Mode "${mode}" overrides unknown token "${childKey}"`);
        }

        if (entry.kind === "untyped") {
            out.push([entry.varName, String(value)]);
            continue;
        }
        assertNoStringReference(value, childKey);
        let type = entry.kind === "scale" ? ("dimension" as TokenType) : entry.type;
        out.push([entry.varName, serializeValue(type, value, ctx, childKey)]);
    }
}

/**
 * A token's declared CSS with each reference to another of this theme's tokens,
 * whole or inside a composite, replaced by that token's raw value. A var() this
 * theme does not declare stays as written, fallback included. Compilation
 * refused every reference cycle, so the substitution ends.
 */
function resolveRaw(varName: string, declared: Map<string, string>): string {
    return replaceVarReferences(declared.get(varName)!, name =>
        declared.has(name) ? resolveRaw(name, declared) : undefined,
    );
}

/**
 * A projected value may itself mention a `var()` of the theme being projected
 * from, and it keeps that variable's name. The reference holds only while the
 * projection declares the variable as the same token: left behind, the cascade
 * resolves it to nothing, and given another value, it silently points there.
 */
function assertReferencesKept(
    projection: Tokens,
    projected: Tokens,
    sourceByVarName: Map<string, Entry>,
): void {
    // Each variable the projection declares, and whether it is still the source
    // token of that name, which needs the projection to reference that token
    // under its own path.
    let kept = new Map<string, boolean>();

    let walkValues = (node: unknown, path: readonly string[]) => {
        if (typeof node === "object" && node !== null && !Array.isArray(node)) {
            for (let [key, value] of Object.entries(node)) walkValues(value, [...path, key]);
            return;
        }
        // Every var() the value mentions, so an interpolated composite is
        // checked as well as a whole-value reference.
        for (let varName of mentionedVarNames(node)) {
            let source = sourceByVarName.get(varName);
            if (source === undefined) continue;
            let same = kept.get(varName);
            if (same === undefined) {
                throw new ThemeError(
                    `"${path.join(".")}" references "${source.key}", which the projection dropped`,
                );
            }
            if (!same) {
                throw new ThemeError(
                    `"${path.join(".")}" references "${source.key}", which the projection replaced with a different value`,
                );
            }
        }
    };

    // Two passes: the first records which variables the projection still
    // declares, the second checks every value against them.
    let record = (node: unknown, path: readonly string[]) => {
        if (typeof node === "object" && node !== null && !Array.isArray(node)) {
            for (let [key, value] of Object.entries(node)) record(value, [...path, key]);
            return;
        }
        let varName = `--${path.map(kebabSegment).join("-")}`;
        kept.set(varName, referenceTarget(node) === varName);
    };
    record(projection, []);
    walkValues(projected, []);
}

function buildAccessor(entries: readonly Entry[]): unknown {
    let root = Object.create(null) as Record<string, unknown>;
    for (let entry of entries) {
        let node = root;
        for (let segment of entry.path.slice(0, -1)) {
            let next = node[segment];
            if (next === undefined) {
                next = Object.create(null) as Record<string, unknown>;
                node[segment] = next;
            }
            node = next as Record<string, unknown>;
        }
        let ref = `var(${entry.varName})`;
        node[entry.path.at(-1)!] = entry.kind === "scale" ? scaleLeaf(ref) : ref;
    }
    return root;
}

function scaleLeaf(ref: string): ScaleFn {
    let fn = (steps: number) => `calc(${ref} * ${steps})`;
    return Object.assign(fn, { token: ref }) as unknown as ScaleFn;
}

function buildCssText(
    declarations: ReadonlyArray<readonly [string, string]>,
    modes: readonly ModeOverrides[],
): string {
    let lines = declarations.map(([name, value]) => `    ${name}: ${value};`);
    // `light-dark()` resolves against `color-scheme`, and an undeclared
    // `color-scheme` behaves as light, so a theme using the function, in a
    // base value or a mode override, would silently keep its light values on a
    // dark system. Declaring it here is what makes the function work; an
    // author who wants something narrower declares their own and wins on
    // source order. The function's name matches in any case, and text inside a
    // quoted string is not a call.
    let emitted = [declarations, ...modes.map(({ overrides }) => overrides)];
    let usesLightDark = emitted.some(list =>
        list.some(([, value]) => functionCalls(value).some(call => call.name === "light-dark")),
    );
    if (usesLightDark) {
        lines.unshift("    color-scheme: light dark;");
    }
    return [`:root {\n${lines.join("\n")}\n}`, ...modeBlocks(modes)].join("\n\n");
}

function createThemeComponent<T>(cssText: string, init: T): ThemeComponent<T> {
    // Escape once at build time, not per render. `innerHTML` only accepts a
    // value made by `unsafeHTML()`; the CSS is the theme's own.
    let markup = unsafeHTML(cssText.replaceAll("</style", "<\\/style"));
    let component = (handle: Handle<ThemeProps>) => () =>
        createElement("style", {
            nonce: handle.props.nonce,
            "data-pitlane-theme": "",
            innerHTML: markup,
        });
    return Object.assign(component, { $theme: init }) as ThemeComponent<T>;
}

function mergeDeep(a: unknown, b: unknown): unknown {
    if (!isPlainRecord(a) || !isPlainRecord(b)) return b;
    let out: Record<string, unknown> = { ...a };
    for (let [key, value] of Object.entries(b)) {
        out[key] = mergeDeep(out[key], value);
    }
    return out;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value) &&
        !isTokenSchema(value)
    );
}

/**
 * A projection holds accessor references, so each one resolves back to
 * the value its token holds. A scale leaf is projected through its
 * `.token`, which is an ordinary reference by the time it arrives.
 */
function reroot(node: unknown, byVarName: Map<string, Entry>): unknown {
    if (typeof node === "object" && node !== null && !Array.isArray(node)) {
        let out: Record<string, unknown> = {};
        for (let [key, value] of Object.entries(node)) out[key] = reroot(value, byVarName);
        return out;
    }
    if (typeof node !== "string") return node;
    let match = REF_RE.exec(node);
    if (match === null) return node;
    let source = byVarName.get(match[1]!);
    if (source === undefined) {
        throw new ThemeError(`"${node}" was not minted by the theme being selected from`);
    }
    return source.value;
}
