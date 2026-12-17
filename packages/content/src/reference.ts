import type {
    ChainableSchema,
    Reference,
    ReferenceSchema,
    RunContext,
    StandardSchemaResult,
} from "./types.ts";

/**
 * A schema that reads an entry id and outputs a pointer into `collection`.
 *
 * Built by hand rather than with `remix/data-schema`'s `createSchema`, so that
 * reading a JSON file into a validated collection needs no framework. The
 * shape is the one `s.object`, `s.array`, and `s.optional` require of anything
 * they hold, so a reference still composes inside them like any other schema.
 *
 * It does not check that the target exists: the collection it points at may
 * not be populated yet, and populating it to check would turn reading one
 * entry into loading every collection it references. A dangling pointer
 * surfaces as `getEntry` resolving to `undefined`.
 */
export function reference<C extends string>(collection: C): ReferenceSchema<C> {
    return chainable<string, Reference<C>>((value, context) => {
        if (typeof value !== "string") {
            let message = `Expected a reference id for collection "${collection}"`;
            return {
                issues: [context.path.length > 0 ? { message, path: context.path } : { message }],
            };
        }
        return { value: { collection, id: value } };
    });
}

/**
 * Wraps a validator in the chainable surface.
 *
 * `pipe`, `refine`, and `transform` behave as `remix/data-schema`'s own do,
 * issue messages and error map included, so a chain written against its
 * documentation means the same thing on a reference.
 */
function chainable<Input, Output>(
    run: (value: unknown, context: RunContext) => StandardSchemaResult<Output>,
): ChainableSchema<Input, Output> {
    let schema: ChainableSchema<Input, Output> = {
        "~standard": {
            version: 1,
            vendor: "pitlane-content",
            validate: (value, options?: unknown) => run(value, { path: [], options }),
        },
        "~run": run,
        pipe: (...checks) => {
            if (checks.length === 0) return schema;
            return chainable((value, context) => {
                let result = run(value, context);
                if (result.issues) return result;
                let output = result.value;
                let failed = checks.find(check => !check.check(output));
                if (!failed) return result;
                let message = failed.message ?? "Check failed";
                return failure(
                    failed.code
                        ? mapped(context, failed.code, message, output, failed.values)
                        : message,
                    context,
                );
            });
        },
        refine: (predicate, message) =>
            chainable((value, context) => {
                let result = run(value, context);
                if (result.issues || predicate(result.value)) return result;
                return failure(
                    message ?? mapped(context, "refine.failed", "Refinement failed", result.value),
                    context,
                );
            }),
        transform: transformer =>
            chainable((value, context) => {
                let result = run(value, context);
                if (result.issues) return result;
                return { value: transformer(result.value) };
            }),
    };

    return schema;
}

/**
 * One issue at the value's place in the input.
 *
 * The path is copied because the combinator holding this schema may reuse its
 * array for the next property once this one returns.
 */
function failure(message: string, context: RunContext) {
    let path = [...context.path];
    return { issues: [path.length > 0 ? { message, path } : { message }] };
}

/** The parse options `remix/data-schema` reads an issue message from. */
interface MessageOptions {
    errorMap?: unknown;
    locale?: unknown;
    libraryOptions?: { errorMap?: unknown; locale?: unknown };
}

type ErrorMap = (context: {
    code: string;
    defaultMessage: string;
    path: RunContext["path"];
    values: Record<string, unknown> | undefined;
    input: unknown;
    locale: string | undefined;
}) => string | undefined;

/**
 * A coded issue's message: the parse's error map has the first say, and
 * `defaultMessage` stands when there is none or it declines.
 *
 * The map and the locale are read from the options directly, or from the
 * Standard Schema `libraryOptions` another caller passes them in, the same
 * two places `remix/data-schema` looks.
 */
function mapped(
    context: RunContext,
    code: string,
    defaultMessage: string,
    input: unknown,
    values?: Record<string, unknown>,
) {
    let options = context.options as MessageOptions | undefined;
    let errorMap = [options?.errorMap, options?.libraryOptions?.errorMap].find(
        (candidate): candidate is ErrorMap => typeof candidate === "function",
    );
    if (!errorMap) return defaultMessage;
    let locale = [options?.locale, options?.libraryOptions?.locale].find(
        (candidate): candidate is string => typeof candidate === "string",
    );
    let path = [...context.path];
    return errorMap({ code, defaultMessage, path, values, input, locale }) ?? defaultMessage;
}
