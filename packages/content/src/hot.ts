/**
 * Browser reloads during development when a file behind a collection
 * changes, for servers that `remix/node-hmr` supervises rather than Vite.
 * See {@link hotContent}.
 *
 * @see {@link https://pitlane.tools/guides/content-no-build | Content guide, without a build}
 *
 * @module
 */
import { contentRoot } from "./prebuild.ts";
import { HOT_COLLECTION } from "./symbols.ts";

/** A file change the supervisor's watcher observed. */
export interface FileEvent {
    event: "add" | "change" | "unlink";
    filePath: string;
}

/** An event for the browser HMR client. A reload is the only one content sends. */
export interface BrowserEvent {
    type: "reload";
    files?: string[];
}

/**
 * The part of `remix/node-hmr`'s `BrowserHmrChannel` this module uses.
 *
 * Declared structurally rather than imported, because importing the module
 * that declares it would pull a Node-only dependency into every bundle this
 * package reaches. {@link hotContent} holds the only import of it, loaded on
 * demand behind its guard.
 */
export interface BrowserHmrChannel {
    readonly url: string;
    /** Shuts the channel down. */
    close(): void;
    /**
     * Registers `handler` for batches of changed files. The browser events it
     * resolves to are sent to connected clients. Returns a function that
     * unregisters it.
     */
    onFileEvents(
        handler: (events: readonly FileEvent[]) => Promise<readonly BrowserEvent[]>,
    ): () => void;
    /** Adds absolute paths to, and removes them from, the set the supervisor watches. */
    updateWatchedFiles(delta: { add: readonly string[]; remove: readonly string[] }): void;
}

interface HotCollection {
    invalidate(): void;
    onPopulated(listener: (files: string[]) => void): () => void;
}

/**
 * Reloads the browser when a file behind a collection changes.
 *
 * Call it once, beside `createContent`, and leave it in for production: it
 * does nothing unless `remix/node-hmr` is supervising the process, which is
 * what a `dev` command does and a production server does not. That is also why
 * nothing Node-only is imported until the guard passes. `remix/node-hmr/runtime`
 * can only be imported by a supervised child, and a Worker without
 * `nodejs_compat` has no `node:` modules at all, so a static import of either
 * would fail this module on the very hosts it is meant to do nothing on.
 *
 * @param content The object `createContent` returned.
 *
 * @see {@link https://pitlane.tools/guides/content-no-build | Content guide, without a build}
 */
export async function hotContent(content: Record<string, unknown>): Promise<void> {
    // Through `globalThis` and optional chaining: a host with no `process`, or
    // one without `env`, such as a Worker, is exactly where this call is left
    // in to do nothing.
    if (!globalThis.process?.env?.REMIX_NODE_HMR) return;

    let { createBrowserHmrChannel } = await import("remix/node-hmr/runtime");
    await watchCollections(content, await createBrowserHmrChannel(), contentRoot());
}

/**
 * The watching itself, over a channel someone else opened.
 *
 * Separated from {@link hotContent} so it can be driven by a channel a test
 * controls: the real one exists only inside a process `remix/node-hmr` started.
 *
 * @internal
 */
export async function watchCollections(
    content: Record<string, unknown>,
    channel: BrowserHmrChannel,
    root: string,
): Promise<void> {
    // On demand, for the reason given on `hotContent`: importing this module
    // has to work on a host with no `node:` modules.
    let path = await import("node:path");
    /** Which collection each watched file belongs to, so an event finds its owner. */
    let owners = new Map<string, Set<HotCollection>>();

    for (let collection of Object.values(content)) {
        let hot = handle(collection);
        if (!hot) continue;

        let watched: string[] = [];
        hot.onPopulated(files => {
            let absolute = files.map(file => path.resolve(root, file));
            channel.updateWatchedFiles({ add: absolute, remove: watched });
            for (let file of watched) owners.get(file)?.delete(hot);
            for (let file of absolute) {
                let set = owners.get(file) ?? new Set();
                set.add(hot);
                owners.set(file, set);
            }
            watched = absolute;
        });
    }

    channel.onFileEvents(async events => {
        let stale = new Set<HotCollection>();
        for (let { filePath } of events) {
            for (let owner of owners.get(path.resolve(root, filePath)) ?? []) stale.add(owner);
        }
        if (stale.size === 0) return [];

        for (let collection of stale) collection.invalidate();

        // One reload however many files were saved together: the page is
        // re-requested once, and every invalidated collection re-reads.
        return [{ type: "reload" }];
    });
}

function handle(collection: unknown): HotCollection | undefined {
    if (typeof collection !== "object" || collection === null) return undefined;
    return (collection as Record<symbol, HotCollection | undefined>)[HOT_COLLECTION];
}
