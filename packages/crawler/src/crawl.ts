import type { HTMLElement } from "./html-parser.ts";

import { parse } from "./html-parser.ts";

/**
 * Requests are dispatched straight into the router, so the origin only
 * satisfies the `Request` constructor and tells a link that stays on the site
 * from one that resolves to another host.
 */
const BASE_URL = "http://localhost";

/** One fetched path and the response the router produced for it. */
export interface CrawlResult {
    /**
     * The path that was requested, decoded as {@link CrawlOptions.spider}
     * describes for a followed link. A starting path is decoded the same way,
     * so `/caf%C3%A9` and a link to `/café` both yield `/café`.
     */
    pathname: string;
    /**
     * Where the response belongs on disk. HTML lands at `<pathname>/index.html`
     * so a static host serves it for the original path; everything else keeps
     * its own path.
     */
    filepath: string;
    /** The router's response. Unconsumed: the body is still readable. */
    response: Response;
}

/**
 * What {@link crawl} fetches and how: the starting paths, whether to follow
 * links and queue assets, how many requests run at once, and hooks for
 * `nofollow` pages and redirects. Every option has a default, so
 * `crawl(router)` walks everything reachable from `/`.
 *
 * @see {@link https://pitlane.tools/guides/crawler | Crawler guide}
 */
export interface CrawlOptions {
    /**
     * Paths to start from. Each starts with `/` and has no query string,
     * fragment, backslash, control character, or dot segment, however it is
     * spelled: `about`, `/search?q=a`, `/about#team`, `/docs/../about`, and
     * `/%2e%2e/x` throw before the first request, naming the path.
     * Percent-escapes are fine, and decode as {@link CrawlOptions.spider}
     * describes: `/caf%C3%A9` is crawled as `/café`.
     *
     * @default ["/"]
     */
    paths?: string[];
    /**
     * Follow `<a href>` and `<link rel="alternate">` to discover more paths.
     * Turn it off to fetch exactly the paths given.
     *
     * A followed link's `href`, exactly as the page's HTML spells it, resolves
     * against the page's path under the URL standard's rules, and loses its
     * query string and fragment: `/search?q=a` and `/about#team` queue
     * `/search` and `/about`, and `/../escape` queues `/escape`.
     * Percent-escapes are decoded, so `/über` and `/%C3%BCber` are one path,
     * written where a static host looks for it. An escaped `/`, `\`, `?`, `#`,
     * `%`, or control character stays escaped, since decoding it would change
     * which path is meant, and its hex digits are uppercased, so `/a%2fb` and
     * `/a%2Fb` are one path. A link that resolves to another origin is skipped.
     *
     * @default true
     */
    spider?: boolean;
    /**
     * Queue the `<link href>`, `<script src>`, and `<img src>` a page
     * references. Turn it off when something else already emitted those files,
     * as a bundler does.
     *
     * @default true
     */
    assets?: boolean;
    /**
     * How many paths to fetch at once: a positive integer. Any other value,
     * such as `0`, a fraction, `NaN`, or `Infinity`, throws before the first
     * request.
     *
     * @default 1
     */
    concurrency?: number;
    /**
     * Crawl a page's links even though the page asked robots not to follow
     * them. Receives the page's path.
     */
    ignorePageNofollow?: (pathname: string) => boolean;
    /**
     * Called for a path that answered with a redirect rather than a document.
     * Nothing is yielded for it: there is no page to write, and the app still
     * answers the path at runtime.
     *
     * Receives the requested path and the `Location` it pointed at, which is
     * `null` for a redirect that named none.
     */
    onRedirect?: (pathname: string, location: string | null) => void;
}

/**
 * What {@link crawl} needs from a router. A `createRouter()` router satisfies
 * it, and so does anything else that answers a `Request` — a built server
 * bundle's default export, a worker-style `{ fetch }` object, a test double.
 */
export interface CrawlTarget {
    /** Answers one request; {@link crawl} sends a `GET` for each queued path. */
    fetch(request: Request): Response | Promise<Response>;
}

/**
 * Walks an app by dispatching requests straight into its router, yielding each
 * response as it arrives. No socket, no server, no browser: the router's
 * `fetch` is the whole transport, so this runs anywhere the app itself runs.
 *
 * Yields in completion order. Every path is fetched at most once. A redirect
 * yields nothing and reports through {@link CrawlOptions.onRedirect}; any
 * other non-2xx response aborts the crawl.
 *
 * @param router The router to crawl.
 * @param options Crawl options.
 * @returns An async iterator of results, one per fetched path.
 *
 * @see {@link https://pitlane.tools/guides/crawler | Crawler guide}
 * @see {@link https://pitlane.tools/guides/prerendering-no-build | Prerendering guide, without a build}
 */
export async function* crawl(
    router: CrawlTarget,
    options: CrawlOptions = {},
): AsyncIterableIterator<CrawlResult> {
    let {
        paths = ["/"],
        spider = true,
        assets = true,
        concurrency = 1,
        ignorePageNofollow,
        onRedirect,
    } = options;

    if (!Number.isInteger(concurrency) || concurrency < 1) {
        throw new RangeError(`crawl(): concurrency must be a positive integer, got ${concurrency}`);
    }

    let starts = paths.map(pathname => {
        let start = resolveStartingPath(pathname);
        if (start != null) return start;
        throw new TypeError(
            `crawl(): every path must start with "/" and have no query string, fragment, ` +
                `backslash, control character, or dot segment; got ${quote(pathname)}`,
        );
    });

    let queue: string[] = [];
    let visited = new Set<string>();
    let results: CrawlResult[] = [];
    let active = 0;
    let error: unknown;

    // A promise the loop parks on while every worker is busy. Each completed
    // fetch swaps in a fresh one and resolves the old, waking the loop once.
    let notify: () => void = () => {};
    let gate = new Promise<void>(resolve => (notify = resolve));
    function bump() {
        let previous = notify;
        gate = new Promise<void>(resolve => (notify = resolve));
        previous();
    }

    enqueue(starts);

    while (true) {
        while (active < concurrency && queue.length > 0) {
            void fetchOne(queue.shift()!);
        }

        if (error) throw error;
        if (results.length > 0) {
            yield results.shift()!;
            continue;
        }
        if (active === 0 && queue.length === 0) break;

        await gate;
    }

    function enqueue(pathnames: string[]) {
        for (let pathname of pathnames) {
            if (visited.has(pathname)) continue;
            visited.add(pathname);
            queue.push(pathname);
        }
    }

    async function fetchOne(pathname: string) {
        active++;
        try {
            // The URL parser drops a trailing space, so `/a ` would fetch `/a`.
            // Escaping every space builds the URL it builds for one elsewhere.
            let url = `${BASE_URL}${pathname.replaceAll(" ", "%20")}`;
            let response = await router.fetch(new Request(url));

            // A redirect is not a page. Failing here would make any app whose
            // "/" points at a real landing path impossible to crawl, and there
            // is nothing to write either way — the app still answers the path
            // at runtime.
            if (response.status >= 300 && response.status < 400) {
                let location = response.headers.get("Location");
                onRedirect?.(pathname, location);

                // Nobody receives this response, so its body is ours to drop.
                await response.body?.cancel();

                // Following it is the same act as following a link, so it is
                // the spider's business and not the fixed list's. Cross-origin
                // and non-navigable targets drop out in resolveAll.
                if (spider && location != null) enqueue(resolveAll([location], pathname));
                return;
            }

            if (!response.ok) {
                let status = [response.status, response.statusText].filter(Boolean).join(" ");
                throw new Error(`Crawl failed: ${status} (${pathname})`);
            }

            if (!response.headers.get("Content-Type")?.includes("text/html")) {
                results.push({ pathname, filepath: pathname, response });
                return;
            }

            // The caller gets an unread body, so parse a clone.
            let cloned = response.clone();
            results.push({
                pathname,
                filepath: pathname.replace(/\/?$/, "/index.html"),
                response,
            });

            let document = parse(await cloned.text());

            if (assets) enqueue(extractAssetPaths(document.elements, pathname));

            if (spider && (ignorePageNofollow?.(pathname) || shouldCrawlLinks(document.elements))) {
                enqueue(extractLinkPaths(document.elements, pathname));
            }
        } catch (thrown) {
            // First failure wins: later workers finishing badly should not
            // mask the error that actually started the cascade.
            error ??= thrown;
        } finally {
            active--;
            bump();
        }
    }
}

function extractAssetPaths(elements: HTMLElement[], baseUrl: string): string[] {
    let hrefs = elements
        .filter(element => element.name === "link" && !rel(element).includes("nofollow"))
        .map(element => element.getAttribute("href"));

    let sources = elements
        .filter(element => element.name === "script" || element.name === "img")
        .map(element => element.getAttribute("src"));

    return resolveAll([...hrefs, ...sources], baseUrl);
}

function extractLinkPaths(elements: HTMLElement[], baseUrl: string): string[] {
    let hrefs = elements
        .filter(
            element =>
                !rel(element).includes("nofollow") &&
                (element.name === "a" ||
                    (element.name === "link" && rel(element).includes("alternate"))),
        )
        .map(element => element.getAttribute("href"));

    return resolveAll(hrefs, baseUrl);
}

function resolveAll(hrefs: (string | null)[], baseUrl: string): string[] {
    let paths: string[] = [];

    for (let href of hrefs) {
        if (href == null || isNonNavigable(href) || !isRelativeUrl(href)) continue;
        let resolved = resolveHref(href, baseUrl);
        if (resolved != null) paths.push(resolved);
    }

    return paths;
}

/** Whether a page opted out of having its links followed. */
function shouldCrawlLinks(elements: HTMLElement[]): boolean {
    return !elements.some(element => {
        if (element.name !== "meta") return false;
        let name = element.getAttribute("name")?.toLowerCase();
        if (name !== "robots" && name !== "googlebot") return false;
        let content = element.getAttribute("content")?.toLowerCase() ?? "";
        return content.split(/[\s,]+/).includes("nofollow");
    });
}

function rel(element: HTMLElement): string[] {
    return element.getAttribute("rel")?.split(/\s+/) ?? [];
}

function isNonNavigable(href: string): boolean {
    return (
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("javascript:") ||
        href.startsWith("data:")
    );
}

function isRelativeUrl(href: string): boolean {
    return !href.startsWith("http://") && !href.startsWith("https://") && !href.startsWith("//");
}

function resolveHref(href: string, baseUrl: string): string | null {
    let url = URL.parse(href, `${BASE_URL}${baseUrl}`);
    if (url?.origin !== BASE_URL) return null;
    return url.pathname.split("/").map(decodeSegment).join("/");
}

/**
 * Decodes one path segment so it names the file a static host looks up, which
 * decodes the request path the same way. A segment stays escaped when decoding
 * would change which path it means: `/` or `\` would split it, `.` or `..`
 * would climb a directory, `?`, `#`, or `%` would change the request built
 * from it, and a control character would be dropped from that request or is
 * no filename. A segment kept escaped has its escapes' hex digits uppercased,
 * so `%2f` and `%2F` name one path, as RFC 3986 says they do.
 */
function decodeSegment(segment: string): string {
    // A malformed escape comes back undecoded, and its `%` keeps it that way.
    let decoded = decodeLoosely(segment);
    let keep =
        /[/\\?#%]/.test(decoded) ||
        hasControlCharacter(decoded) ||
        decoded === "." ||
        decoded === "..";
    return keep ? segment.replace(/%[\da-f]{2}/gi, escape => escape.toUpperCase()) : decoded;
}

/**
 * What a starting path is crawled as: its resolved form, when that differs
 * from what was written only in percent-encoding, so `/caf%C3%A9` is crawled
 * as `/café`. `null` when resolving changed anything else — a missing leading
 * `/`, a query string or fragment, a dot segment in any spelling, a backslash
 * read as a separator — since the path would then request one page and be
 * written as another, possibly outside the output directory. A raw control
 * character is `null` too, however it resolves: the URL parser drops some and
 * escapes others, so what was written is ambiguous.
 */
function resolveStartingPath(pathname: string): string | null {
    if (hasControlCharacter(pathname)) return null;
    let resolved = resolveHref(pathname, "/");
    if (resolved == null) return null;

    let written = pathname.split("/");
    let segments = resolved.split("/");
    let onlyEncodingDiffers =
        written.length === segments.length &&
        written.every(
            (segment, index) => decodeLoosely(segment) === decodeLoosely(segments[index]),
        );
    return onlyEncodingDiffers ? resolved : null;
}

/**
 * `text` as a JSON string, with DEL and the C1 controls escaped as well as the
 * C0 ones JSON escapes, so an error message shows every control character.
 */
function quote(text: string): string {
    return JSON.stringify(text).replace(
        /[\u007f-\u009f]/g,
        character => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
}

/** Whether `text` holds a C0 control character or DEL. */
function hasControlCharacter(text: string): boolean {
    for (let index = 0; index < text.length; index++) {
        let code = text.charCodeAt(index);
        if (code <= 0x1f || code === 0x7f) return true;
    }
    return false;
}

function decodeLoosely(segment: string): string {
    try {
        return decodeURIComponent(segment);
    } catch {
        return segment;
    }
}
