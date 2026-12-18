import * as fc from "fast-check";
import * as path from "node:path";
import { createRouter } from "remix/router";
import { describe, expect, it } from "vitest";

import type { CrawlOptions, CrawlTarget } from "./crawl.ts";

import { crawl } from "./crawl.ts";

function html(content: string): Response {
    return new Response(content, { headers: { "Content-Type": "text/html" } });
}

function css(content = ""): Response {
    return new Response(content, { headers: { "Content-Type": "text/css" } });
}

function js(content = ""): Response {
    return new Response(content, {
        headers: { "Content-Type": "application/javascript" },
    });
}

/**
 * A site whose page at `page` links to `hrefs` and whose every other path is
 * an empty page. `requested` collects the pathname of each request it gets.
 */
function linksAt(page: string, hrefs: string[]): CrawlTarget & { requested: string[] } {
    let body = hrefs.map(href => `<a href="${href}">link</a>`).join("");
    let requested: string[] = [];
    return {
        requested,
        fetch(request) {
            let { pathname } = new URL(request.url);
            requested.push(pathname);
            return html(pathname === page ? body : "<html></html>");
        },
    };
}

/** A path as a rejection quotes it: JSON, with DEL and the C1 controls escaped too. */
function shown(pathname: string): string {
    return JSON.stringify(pathname).replace(
        /[\u007f-\u009f]/g,
        character => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
}

/** Every `[pathname, filepath]` a crawl yields, sorted by pathname. */
async function crawled(
    target: CrawlTarget,
    options?: CrawlOptions,
): Promise<[pathname: string, filepath: string][]> {
    let results: [string, string][] = [];
    for await (let { pathname, filepath } of crawl(target, options)) {
        results.push([pathname, filepath]);
    }
    // Paths are unique, so no two compare equal.
    return results.toSorted(([a], [b]) => (a < b ? -1 : 1));
}

describe("crawl(router)", () => {
    it("visits the root path by default", async () => {
        let router = createRouter();
        router.get("/", () => html("hello"));

        let visited: [string, string, string][] = [];
        for await (let { pathname, filepath, response } of crawl(router)) {
            visited.push([pathname, filepath, await response.text()]);
        }
        expect(visited).toEqual([["/", "/index.html", "hello"]]);
    });

    it("visits custom initial paths", async () => {
        let router = createRouter();
        router.get("/a", () => html("A"));
        router.get("/b", () => html("B"));

        let visited: [string, string, string][] = [];
        for await (let { pathname, filepath, response } of crawl(router, {
            paths: ["/a", "/b"],
        })) {
            visited.push([pathname, filepath, await response.text()]);
        }
        expect(visited).toEqual([
            ["/a", "/a/index.html", "A"],
            ["/b", "/b/index.html", "B"],
        ]);
    });

    it("rejects a starting path without a leading slash before fetching anything", async () => {
        let fetches = 0;
        let target = {
            fetch() {
                fetches++;
                return html("<html></html>");
            },
        };

        await expect(
            crawl(target, { paths: ["/", "about"], spider: false }).next(),
        ).rejects.toThrow('"about"');
        expect(fetches).toBe(0);
    });

    it.each(
        [
            "/search?q=a",
            "/about#team",
            "/../x",
            "/a/./b",
            "/%2e%2e/x",
            "/x/%2E.",
            "/a\\..\\..\\x",
            "/a\\b",
            "/a\nb",
            "/a\tb",
            "/a\u0000b",
            "/a\u0001b",
            "/a\u007fb",
        ].map(pathname => ({ pathname, shown: shown(pathname) })),
    )(
        "rejects the starting path $shown, which could escape the root or name another page, before fetching anything",
        async ({ pathname }) => {
            let fetches = 0;
            let target = {
                fetch() {
                    fetches++;
                    return html("<html></html>");
                },
            };

            await expect(
                crawl(target, { paths: ["/", pathname], spider: false }).next(),
            ).rejects.toThrow(shown(pathname));
            expect(fetches).toBe(0);
        },
    );

    it.each([
        { pathname: "/a\u007fb/..", quoted: String.raw`"/a\u007fb/.."` },
        { pathname: "/a\u0085b/..", quoted: String.raw`"/a\u0085b/.."` },
        { pathname: "/a\u0001b", quoted: String.raw`"/a\u0001b"` },
        { pathname: "/a\nb", quoted: String.raw`"/a\nb"` },
    ])(
        "quotes a rejected path with its control characters escaped: $quoted",
        async ({ pathname, quoted }) => {
            await expect(crawl(linksAt("/", []), { paths: [pathname] }).next()).rejects.toThrow(
                `got ${quoted}`,
            );
        },
    );

    it("crawls a percent-encoded starting path under its decoded form", async () => {
        let target = linksAt("/", []);

        expect(
            await crawled(target, { paths: ["/caf%C3%A9", "/a%20b", "/a%2Fb"], spider: false }),
        ).toEqual([
            ["/a b", "/a b/index.html"],
            ["/a%2Fb", "/a%2Fb/index.html"],
            ["/café", "/café/index.html"],
        ]);
        expect(target.requested).toEqual(["/caf%C3%A9", "/a%20b", "/a%2Fb"]);
    });

    it("fetches a percent-encoded starting path once when a page links to it", async () => {
        expect(await crawled(linksAt("/", ["/café"]), { paths: ["/", "/caf%C3%A9"] })).toEqual([
            ["/", "/index.html"],
            ["/café", "/café/index.html"],
        ]);
    });

    it("accepts a starting path already in resolved form", async () => {
        let paths = ["/über", "/my page", "/a%2Fb", "/.well-known/x"];

        expect(await crawled(linksAt("/", []), { paths, spider: false })).toEqual([
            ["/.well-known/x", "/.well-known/x/index.html"],
            ["/a%2Fb", "/a%2Fb/index.html"],
            ["/my page", "/my page/index.html"],
            ["/über", "/über/index.html"],
        ]);
    });

    it("never yields a filepath outside the output directory for an accepted starting path", async () => {
        let segment = fc.constantFrom(
            "",
            ".",
            "..",
            "%2e",
            "%2E%2e",
            "a\\..\\..",
            "%2e%2e%2f",
            "a%2Fb",
            "%00",
            "x#y",
            "x?y",
            "über",
            "%C3%BC",
            "page",
        );
        let pathname = fc
            .array(segment, { maxLength: 6 })
            .map(segments => `/${segments.join("/")}`);

        await fc.assert(
            fc.asyncProperty(pathname, async start => {
                let results: [string, string][];
                try {
                    results = await crawled(linksAt("/", []), { paths: [start], spider: false });
                } catch (error) {
                    expect(error).toBeInstanceOf(TypeError);
                    return;
                }
                for (let [, filepath] of results) {
                    let relative = filepath.replace(/^\/+/, "");
                    expect(path.posix.join("/out", relative)).toMatch(/^\/out\//);
                    expect(path.win32.join("C:\\out", relative)).toMatch(/^C:\\out\\/);
                }
            }),
            { seed: 5, numRuns: 300 },
        );
    });

    it("uses correct file paths based on content type", async () => {
        let router = createRouter();
        router.get("/", () => html("<html></html>"));
        router.get("/about", () => html("<html></html>"));
        router.get("/about/", () => html("<html></html>"));
        router.get("/style.css", () => css("body {}"));
        router.get("/app.js", () => js("console.log()"));

        let filepaths: string[] = [];
        for await (let { filepath } of crawl(router, {
            paths: ["/", "/about", "/about/", "/style.css", "/app.js"],
        })) {
            filepaths.push(filepath);
        }
        expect(filepaths).toEqual([
            "/index.html",
            "/about/index.html",
            "/about/index.html",
            "/style.css",
            "/app.js",
        ]);
    });

    it("does not follow links when spider is false", async () => {
        let router = createRouter();
        router.get("/", () => html('<a href="/about">About</a>'));
        router.get("/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, { spider: false })) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/"]);
    });

    it("follows links by default (spider is true)", async () => {
        let router = createRouter();
        router.get("/", () => html('<a href="/about">About</a>'));
        router.get("/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/about"]);
    });

    it("queues CSS, JS, and image assets regardless of spider mode", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <link rel="stylesheet" href="/style.css">
                <script src="/app.js"></script>
                <img src="/logo.png">
            `),
        );
        router.get("/style.css", () => css("body {}"));
        router.get("/app.js", () => js());
        router.get(
            "/logo.png",
            () => new Response("", { headers: { "Content-Type": "image/png" } }),
        );

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, { spider: false })) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/style.css", "/app.js", "/logo.png"]);
    });

    it("skips absolute http/https URLs by default", async () => {
        let router = createRouter();
        router.get("/", () => html('<a href="https://example.com/page">External</a>'));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/"]);
    });

    it("skips protocol-relative URLs by default", async () => {
        let router = createRouter();
        router.get("/", () => html('<a href="//example.com/page">External</a>'));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/"]);
    });

    it("skips non-navigable href schemes", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <a href="#section">Anchor</a>
                <a href="mailto:a@b.com">Email</a>
                <a href="tel:123">Phone</a>
                <a href="javascript:void(0)">JS</a>
                <a href="data:text/plain,hello">Data</a>
                <a href="/real">Real</a>
            `),
        );
        router.get("/real", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/real"]);
    });

    it('does not follow links with rel="nofollow"', async () => {
        let router = createRouter();
        router.get("/", () =>
            html('<a href="/nofollow" rel="nofollow">Skip</a><a href="/follow">Follow</a>'),
        );
        router.get("/follow", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/follow"]);
    });

    it("queues preload/prefetch link elements", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <link rel="preload" href="/preload.css" as="style">
                <link rel="prefetch" href="/prefetch.js">
                <link rel="modulepreload" href="/module.js">
                <link rel="stylesheet" href="/real.css">
            `),
        );
        router.get("/preload.css", () => css());
        router.get("/prefetch.js", () => js());
        router.get("/module.js", () => js());
        router.get("/real.css", () => css());

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/preload.css", "/prefetch.js", "/module.js", "/real.css"]);
    });

    it("resolves relative hrefs against the current page URL", async () => {
        let router = createRouter();
        router.get("/blog/", () => html('<a href="post-1">Post 1</a>'));
        router.get("/blog/post-1", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, { paths: ["/blog/"] })) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/blog/", "/blog/post-1"]);
    });

    it("throws on an error response", async () => {
        let router = createRouter();
        router.get("/", () => new Response("Not Found", { status: 404, statusText: "Not Found" }));

        let crawlAll = async () => {
            for await (let { response } of crawl(router)) {
                expect(response.ok).toBe(true);
            }
        };

        await expect(crawlAll()).rejects.toThrow("Crawl failed: 404 Not Found (/)");
    });

    it("includes only the status when there is no status text", async () => {
        let router = createRouter();
        router.get("/", () => new Response("nope", { status: 500, statusText: "" }));

        let crawlAll = async () => {
            for await (let _ of crawl(router)) {
            }
        };

        await expect(crawlAll()).rejects.toThrow("Crawl failed: 500 (/)");
    });

    it("yields nothing for a redirect and reports it", async () => {
        let router = createRouter();
        router.get("/", () => new Response(null, { status: 302, headers: { Location: "/home" } }));
        router.get("/home", () => html("Home"));

        let redirects: [string, string | null][] = [];
        let visited: string[] = [];
        for await (let { pathname } of crawl(router, {
            paths: ["/", "/home"],
            spider: false,
            onRedirect: (pathname, location) => redirects.push([pathname, location]),
        })) {
            visited.push(pathname);
        }

        expect(visited).toEqual(["/home"]);
        expect(redirects).toEqual([["/", "/home"]]);
    });

    it("follows a redirect when spidering", async () => {
        let router = createRouter();
        router.get("/", () => new Response(null, { status: 302, headers: { Location: "/home" } }));
        router.get("/home", () => html("Home"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, { paths: ["/"], spider: true })) {
            visited.push(pathname);
        }

        expect(visited).toEqual(["/home"]);
    });

    it("does not follow a redirect when spidering is off", async () => {
        let router = createRouter();
        router.get("/", () => new Response(null, { status: 302, headers: { Location: "/home" } }));
        router.get("/home", () => html("Home"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, { paths: ["/"], spider: false })) {
            visited.push(pathname);
        }

        expect(visited).toEqual([]);
    });

    it("does not follow a redirect to another origin", async () => {
        let router = createRouter();
        router.get(
            "/",
            () =>
                new Response(null, { status: 302, headers: { Location: "https://example.com/" } }),
        );

        let redirects: [string, string | null][] = [];
        let visited: string[] = [];
        for await (let { pathname } of crawl(router, {
            paths: ["/"],
            spider: true,
            onRedirect: (pathname, location) => redirects.push([pathname, location]),
        })) {
            visited.push(pathname);
        }

        expect(visited).toEqual([]);
        expect(redirects).toEqual([["/", "https://example.com/"]]);
    });

    it("reports a redirect that names no location", async () => {
        let router = createRouter();
        router.get("/", () => new Response(null, { status: 304 }));

        let redirects: [string, string | null][] = [];
        for await (let _ of crawl(router, {
            paths: ["/"],
            spider: true,
            onRedirect: (pathname, location) => redirects.push([pathname, location]),
        })) {
        }

        expect(redirects).toEqual([["/", null]]);
    });

    it("fetches pages concurrently when concurrency > 1", async () => {
        let router = createRouter();
        let inflight = 0;
        let maxInflight = 0;
        let allStarted = Promise.withResolvers<void>();
        let a = Promise.withResolvers<Response>();
        let b = Promise.withResolvers<Response>();
        let c = Promise.withResolvers<Response>();

        function slowHtml(pending: PromiseWithResolvers<Response>): Promise<Response> {
            inflight++;
            maxInflight = Math.max(maxInflight, inflight);
            if (inflight === 3) allStarted.resolve();
            return pending.promise.finally(() => {
                inflight--;
            });
        }

        router.get("/", () => html('<a href="/a">A</a><a href="/b">B</a><a href="/c">C</a>'));
        router.get("/a", () => slowHtml(a));
        router.get("/b", () => slowHtml(b));
        router.get("/c", () => slowHtml(c));

        let visited: string[] = [];
        let consume = (async () => {
            for await (let { pathname } of crawl(router, { concurrency: 3 })) {
                visited.push(pathname);
            }
        })();

        await allStarted.promise;
        expect(
            maxInflight,
            `expected concurrent requests, got max inflight: ${maxInflight}`,
        ).toBeGreaterThan(1);
        a.resolve(html("<html></html>"));
        b.resolve(html("<html></html>"));
        c.resolve(html("<html></html>"));
        await consume;

        expect(visited.toSorted()).toEqual(["/", "/a", "/b", "/c"]);
    });

    it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
        "rejects a concurrency of %s before fetching anything",
        async concurrency => {
            let fetches = 0;
            let target = {
                fetch() {
                    fetches++;
                    return html("<html></html>");
                },
            };

            await expect(crawl(target, { concurrency }).next()).rejects.toThrow("concurrency");
            expect(fetches).toBe(0);
        },
    );

    it("does not visit the same path twice", async () => {
        let router = createRouter();
        router.get("/", () => html('<a href="/shared">Shared</a>'));
        router.get("/about", () => html('<a href="/shared">Shared</a>'));
        router.get("/shared", () => html("<html></html>"));

        let visitCount: Record<string, number> = {};
        for await (let { pathname } of crawl(router, { paths: ["/", "/about"] })) {
            visitCount[pathname] = (visitCount[pathname] ?? 0) + 1;
        }
        expect(visitCount["/shared"]).toBe(1);
    });

    it('follows same-site link[rel="alternate"]', async () => {
        let router = createRouter();
        router.get("/", () =>
            html('<link rel="alternate" type="text/markdown" href="/index.md"><h1>Home</h1>'),
        );
        router.get(
            "/index.md",
            () => new Response("# Home", { headers: { "Content-Type": "text/markdown" } }),
        );

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited.toSorted()).toEqual(["/", "/index.md"]);
    });

    it('skips cross-origin link[rel="alternate"] hrefs', async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <link rel="alternate" type="application/rss+xml" href="https://example.com/feed.xml">
                <link rel="alternate" type="application/rss+xml" href="//example.com/feed.xml">
            `),
        );

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/"]);
    });

    it('does not follow links on pages with <meta name="robots" content="nofollow">', async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <meta name="robots" content="nofollow">
                <a href="/about">About</a>
                <a href="/contact">Contact</a>
            `),
        );
        router.get("/about", () => html("<html></html>"));
        router.get("/contact", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/"]);
    });

    it("follows links on matching pages when page-level nofollow is ignored", async () => {
        let router = createRouter();
        router.get("/v1.2.3/", () =>
            html(`
                <meta name="robots" content="noindex, nofollow">
                <a href="/v1.2.3/about">About</a>
            `),
        );
        router.get("/v1.2.3/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, {
            paths: ["/v1.2.3/"],
            ignorePageNofollow: pathname => pathname.startsWith("/v1.2.3/"),
        })) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/v1.2.3/", "/v1.2.3/about"]);
    });

    it("still honors page-level nofollow when ignorePageNofollow does not match", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <meta name="robots" content="noindex, nofollow">
                <a href="/about">About</a>
            `),
        );
        router.get("/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, {
            ignorePageNofollow: pathname => pathname.startsWith("/v1.2.3/"),
        })) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/"]);
    });

    it('does not follow links on pages with <meta name="googlebot" content="nofollow">', async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <meta name="googlebot" content="nofollow">
                <a href="/about">About</a>
            `),
        );
        router.get("/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/"]);
    });

    it("still follows links on pages without a meta robots nofollow directive", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <meta name="robots" content="noindex">
                <a href="/about">About</a>
            `),
        );
        router.get("/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/about"]);
    });

    it("still queues assets even when meta robots nofollow prevents link following", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <meta name="robots" content="nofollow">
                <link rel="stylesheet" href="/style.css">
                <a href="/about">About</a>
            `),
        );
        router.get("/style.css", () => css());
        router.get("/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited.toSorted()).toEqual(["/", "/style.css"]);
    });

    it('does not follow link[rel="alternate nofollow"]', async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <link rel="alternate nofollow" type="text/markdown" href="/skip.md">
                <link rel="alternate" type="text/markdown" href="/follow.md">
            `),
        );
        router.get(
            "/skip.md",
            () => new Response("skip", { headers: { "Content-Type": "text/markdown" } }),
        );
        router.get(
            "/follow.md",
            () => new Response("follow", { headers: { "Content-Type": "text/markdown" } }),
        );

        let visited: string[] = [];
        for await (let { pathname } of crawl(router)) {
            visited.push(pathname);
        }
        expect(visited.toSorted()).toEqual(["/", "/follow.md"]);
    });

    it("does not queue assets when assets is false but still follows page links", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <link rel="stylesheet" href="/style.css">
                <script src="/app.js"></script>
                <img src="/logo.png">
                <a href="/about">About</a>
            `),
        );
        router.get("/about", () => html("<html></html>"));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, { assets: false })) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/about"]);
    });

    it("fetches only explicit paths when assets and spider are false", async () => {
        let router = createRouter();
        router.get("/", () =>
            html(`
                <link rel="stylesheet" href="/style.css">
                <script src="/app.js"></script>
                <img src="/logo.png">
                <a href="/about">About</a>
            `),
        );
        router.get("/other", () => html('<a href="/another">Another</a>'));

        let visited: string[] = [];
        for await (let { pathname } of crawl(router, {
            paths: ["/", "/other"],
            assets: false,
            spider: false,
        })) {
            visited.push(pathname);
        }
        expect(visited).toEqual(["/", "/other"]);
    });

    describe("following a link", () => {
        it("resolves dot segments without leaving the root", async () => {
            expect(await crawled(linksAt("/", ["/../../escape", "/docs/./../about"]))).toEqual([
                ["/", "/index.html"],
                ["/about", "/about/index.html"],
                ["/escape", "/escape/index.html"],
            ]);
        });

        it("drops the fragment and fetches the page once", async () => {
            expect(await crawled(linksAt("/", ["/about#team", "/about"]))).toEqual([
                ["/", "/index.html"],
                ["/about", "/about/index.html"],
            ]);
        });

        it("drops the query string, so one page is written for every query", async () => {
            expect(await crawled(linksAt("/", ["/search?q=a", "/search?q=b"]))).toEqual([
                ["/", "/index.html"],
                ["/search", "/search/index.html"],
            ]);
        });

        it("decodes the path, so it matches the same starting path", async () => {
            let target = linksAt("/", ["/über", "/%C3%BCber"]);

            expect(await crawled(target, { paths: ["/", "/über"] })).toEqual([
                ["/", "/index.html"],
                ["/über", "/über/index.html"],
            ]);
            expect(target.requested).toEqual(["/", "/%C3%BCber"]);
        });

        it("decodes a relative link resolved against its page", async () => {
            expect(
                await crawled(linksAt("/blog/", ["über", "./my%20post"]), { paths: ["/blog/"] }),
            ).toEqual([
                ["/blog/", "/blog/index.html"],
                ["/blog/my post", "/blog/my post/index.html"],
                ["/blog/über", "/blog/über/index.html"],
            ]);
        });

        it("keeps an escaped separator encoded, so it cannot climb out of the root", async () => {
            expect(
                await crawled(linksAt("/", ["/a%2Fb", "/a%5Cb", "/%2e%2e/x", "/%2e%2e%2fy"])),
            ).toEqual([
                ["/", "/index.html"],
                ["/%2E%2E%2Fy", "/%2E%2E%2Fy/index.html"],
                ["/a%2Fb", "/a%2Fb/index.html"],
                ["/a%5Cb", "/a%5Cb/index.html"],
                ["/x", "/x/index.html"],
            ]);
        });

        it("keeps an escaped ?, #, or % encoded, so the page it names is the one requested", async () => {
            let target = linksAt("/", ["/c%23", "/d%3F", "/e%25"]);

            expect(await crawled(target)).toEqual([
                ["/", "/index.html"],
                ["/c%23", "/c%23/index.html"],
                ["/d%3F", "/d%3F/index.html"],
                ["/e%25", "/e%25/index.html"],
            ]);
            expect(target.requested.toSorted()).toEqual(["/", "/c%23", "/d%3F", "/e%25"]);
        });

        it("keeps an escaped control character encoded, so the page it names is the one requested", async () => {
            let hrefs = ["/a%00b", "/a%09b", "/a%0Ab", "/a%0Db", "/a%1Fb", "/a%7Fb"];
            let target = linksAt("/", hrefs);

            expect(await crawled(target)).toEqual([
                ["/", "/index.html"],
                ...hrefs.map(href => [href, `${href}/index.html`]),
            ]);
            expect(target.requested.toSorted()).toEqual(["/", ...hrefs]);
        });

        it("fetches a page once when paths differ only in the case of an escape kept encoded", async () => {
            let target = linksAt("/", ["/a%2fb", "/a%2Fb", "/%5c", "/%5C", "/c%2Fd"]);

            expect(await crawled(target, { paths: ["/", "/c%2fd"] })).toEqual([
                ["/", "/index.html"],
                ["/%5C", "/%5C/index.html"],
                ["/a%2Fb", "/a%2Fb/index.html"],
                ["/c%2Fd", "/c%2Fd/index.html"],
            ]);
            expect(target.requested.toSorted()).toEqual(["/", "/%5C", "/a%2Fb", "/c%2Fd"]);
        });

        it("fetches a path that ends in an escaped space as the path it yields", async () => {
            let target = linksAt("/", ["/a%20"]);

            expect(await crawled(target, { paths: ["/", "/b%20"] })).toEqual([
                ["/", "/index.html"],
                ["/a ", "/a /index.html"],
                ["/b ", "/b /index.html"],
            ]);
            expect(target.requested.toSorted()).toEqual(["/", "/a%20", "/b%20"]);
        });

        it("skips a link that resolves to another origin", async () => {
            expect(
                await crawled(linksAt("/", ["/\\evil.example/x", "HTTP://example.com/y"])),
            ).toEqual([["/", "/index.html"]]);
        });

        it("never yields a path that leaves the output directory or carries a query or fragment", async () => {
            let segment = fc.constantFrom(
                "",
                ".",
                "..",
                "%2e",
                "%2E%2e",
                ".%2e",
                "a\\..\\..",
                "%2e%2e%2f",
                "%2e%2e%5C",
                "a%2Fb",
                "%00",
                "x#y",
                "x?y",
                "%23",
                "%3F",
                "%25",
                "%zz",
                "über",
                "%C3%BC",
                "page",
            );
            let href = fc
                .tuple(fc.constantFrom("/", "", "./", "../"), fc.array(segment, { maxLength: 6 }))
                .map(([prefix, segments]) => prefix + segments.join("/"));

            await fc.assert(
                fc.asyncProperty(fc.array(href, { minLength: 1, maxLength: 4 }), async hrefs => {
                    let target = linksAt("/docs/guide/", hrefs);
                    for (let [pathname, filepath] of await crawled(target, {
                        paths: ["/docs/guide/"],
                    })) {
                        expect(pathname).toMatch(/^\/[^?#\0]*$/);
                        let relative = filepath.replace(/^\/+/, "");
                        expect(path.posix.join("/out", relative)).toMatch(/^\/out\//);
                        expect(path.win32.join("C:\\out", relative)).toMatch(/^C:\\out\\/);
                    }
                }),
                { seed: 5, numRuns: 300 },
            );
        });

        it("fetches the page it yields, for a starting path and every link it follows", async () => {
            let segment = fc.constantFrom(
                "",
                "page",
                " ",
                "a ",
                "%20",
                "a%20",
                "\n",
                "a\tb",
                "\u0001",
                "\u007f",
                "%00",
                "%09",
                "%0A",
                "%0d",
                "%1F",
                "%7F",
                "%2F",
                "%23",
                "%3F",
                "%25",
                "über",
                "%C3%BC",
            );
            let pathname = fc
                .array(segment, { minLength: 1, maxLength: 4 })
                .map(segments => `/${segments.join("/")}`);
            // Every segment fully decoded, so two spellings of one path match.
            let decoded = (pathname: string) =>
                pathname.split("/").map(segment => {
                    try {
                        return decodeURIComponent(segment);
                    } catch {
                        return segment;
                    }
                });

            await fc.assert(
                fc.asyncProperty(
                    pathname,
                    fc.array(pathname, { maxLength: 4 }),
                    async (start, hrefs) => {
                        let links = hrefs.map(href => `<a href="${href}">link</a>`).join("");
                        let target: CrawlTarget = {
                            fetch: request =>
                                new Response(links, {
                                    headers: {
                                        "Content-Type": "text/html",
                                        "X-Requested": new URL(request.url).pathname,
                                    },
                                }),
                        };

                        let fetched: [requested: string, yielded: string][] = [];
                        try {
                            for await (let { pathname, response } of crawl(target, {
                                paths: [start],
                            })) {
                                fetched.push([response.headers.get("X-Requested")!, pathname]);
                            }
                        } catch (error) {
                            // A starting path the crawl rejects fetches nothing.
                            expect(error).toBeInstanceOf(TypeError);
                            expect((error as TypeError).message).toMatch(/^crawl\(\): every path/);
                            return;
                        }

                        for (let [requested, yielded] of fetched) {
                            expect(decoded(requested)).toEqual(decoded(yielded));
                        }
                    },
                ),
                { seed: 5, numRuns: 300 },
            );
        });
    });

    it("leaves the yielded HTML response body readable", async () => {
        let router = createRouter();
        router.get("/", () => html("<h1>Home</h1>"));

        let body = "";
        for await (let { response } of crawl(router)) {
            body = await response.text();
        }
        expect(body).toBe("<h1>Home</h1>");
    });
});
