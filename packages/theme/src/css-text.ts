/**
 * One function call in CSS text. `name` is lowercased, because CSS function
 * names are ASCII case-insensitive; the offsets are where the name starts, its
 * opening parenthesis, and the character after its matching closing one.
 *
 * @internal
 */
export interface FunctionCall {
    name: string;
    start: number;
    open: number;
    end: number;
}

const IDENT_CHAR_RE = /[\w-]/;
const CUSTOM_PROPERTY_RE = /^--[\w-]+$/;

/**
 * Every closed function call in a CSS value, nested calls included, in the
 * order they open. Parentheses balance, so a call ends at its own closing
 * parenthesis, after any fallback or argument that holds parentheses too.
 * Quoted strings and CSS comments are skipped whole, and a backslash escapes
 * the character after it, so a font name such as `"var(--x)"`, commented-out
 * code, and an escaped parenthesis are text rather than syntax.
 *
 * @internal
 */
export function functionCalls(value: string): FunctionCall[] {
    let calls: FunctionCall[] = [];
    // One slot per open parenthesis: its call, or undefined for a bare group.
    let open: Array<FunctionCall | undefined> = [];
    for (let index = 0; index < value.length; index++) {
        let char = value[index];
        if (char === "\\") {
            index++;
        } else if (char === '"' || char === "'") {
            index = stringEnd(value, index);
        } else if (char === "/" && value[index + 1] === "*") {
            let close = value.indexOf("*/", index + 2);
            index = close === -1 ? value.length : close + 1;
        } else if (char === "(") {
            let start = index;
            while (start > 0 && IDENT_CHAR_RE.test(value[start - 1]!)) start--;
            let call =
                start === index
                    ? undefined
                    : {
                          name: value.slice(start, index).toLowerCase(),
                          start,
                          open: index,
                          end: -1,
                      };
            if (call !== undefined) calls.push(call);
            open.push(call);
        } else if (char === ")") {
            let call = open.pop();
            if (call !== undefined) call.end = index + 1;
        }
    }
    return calls.filter(call => call.end !== -1);
}

/**
 * The index of the quote that closes the string opening at `quote`, or the
 * value's length for an unclosed one. A backslash escapes the character after
 * it, quotes included.
 */
function stringEnd(value: string, quote: number): number {
    for (let index = quote + 1; index < value.length; index++) {
        if (value[index] === "\\") index++;
        else if (value[index] === value[quote]) return index;
    }
    return value.length;
}

/**
 * The custom property a `var()` call names: its first argument, trimmed, with
 * any fallback after the comma ignored. `null` for another function, or for a
 * first argument that is not a custom property name.
 */
function varCallName(value: string, call: FunctionCall): string | null {
    if (call.name !== "var") return null;
    let args = value.slice(call.open + 1, call.end - 1);
    let comma = args.indexOf(",");
    let name = (comma === -1 ? args : args.slice(0, comma)).trim();
    return CUSTOM_PROPERTY_RE.test(name) ? name : null;
}

/**
 * Every custom property a value's `var()` calls name, including a reference
 * interpolated into a composite and one inside another `var()`'s fallback. A
 * composite is authored as CSS text, so a reference in a shadow or a
 * transition shows up here rather than as the whole value.
 *
 * @internal
 */
export function mentionedVarNames(value: unknown): string[] {
    if (typeof value !== "string") return [];
    let names: string[] = [];
    for (let call of functionCalls(value)) {
        let name = varCallName(value, call);
        if (name !== null) names.push(name);
    }
    return names;
}

/**
 * Replaces each `var()` call, fallback and all, with what `resolve` returns for
 * the custom property it names. A call `resolve` returns `undefined` for stays
 * as written, including any `var()` in its fallback.
 *
 * @internal
 */
export function replaceVarReferences(
    value: string,
    resolve: (varName: string) => string | undefined,
): string {
    let out = "";
    let copied = 0;
    for (let call of functionCalls(value)) {
        if (call.start < copied) continue;
        let name = varCallName(value, call);
        if (name === null) continue;
        out +=
            value.slice(copied, call.start) + (resolve(name) ?? value.slice(call.start, call.end));
        copied = call.end;
    }
    return out + value.slice(copied);
}
