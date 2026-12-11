import { readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withEdgeCache } from "./edge-cache.ts";
import { PAGES, kindOf, withMarkdown } from "./markdown.ts";

const ORIGIN = "https://our-street.example.org";
const ROUTES = readdirSync(new URL("../app", import.meta.url), {
	withFileTypes: true,
})
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name);
const ctx = {
	waitUntil() {},
	passThroughOnException() {},
} as unknown as ExecutionContext;
const BROWSER =
	"text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,*/*;q=0.8";
const SESSION = "__Host-session=abc; locale=he";

// Every Markdown answer is logged; the tests read the log, never print it.
beforeEach(() => {
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
	vi.restoreAllMocks();
});

/** An app that answers every address, and remembers what it was asked. */
function app(answer?: (request: Request) => Response | Promise<Response>) {
	const asked: Request[] = [];
	return {
		asked,
		fetch: vi.fn(async (request: Request) => {
			asked.push(request);
			if (answer) return answer(request);
			const { pathname } = new URL(request.url);
			if (pathname === "/llms.txt")
				return new Response("# Our Street Library\n", {
					headers: {
						"content-type": "text/markdown; charset=utf-8",
						"cache-control": "public, max-age=86400",
						"set-cookie": "locale=en",
					},
				});
			if (pathname.endsWith(".md") || pathname.startsWith("/works.md/"))
				return new Response(`# Twin of ${pathname}\n`, {
					headers: { "content-type": "text/markdown; charset=utf-8" },
				});
			return new Response("<html>page</html>", {
				headers: { "content-type": "text/html; charset=utf-8" },
			});
		}),
	};
}

const ask = (
	handler: ReturnType<typeof withMarkdown>,
	path: string,
	headers: Record<string, string> = { accept: "text/markdown" },
	method = "GET",
) =>
	handler.fetch(new Request(`${ORIGIN}${path}`, { method, headers }), {}, ctx);

describe("kindOf", () => {
	it("knows every address the app has, each on purpose", () => {
		const untold = ROUTES.filter(
			(name) =>
				!name.includes(".") &&
				!name.startsWith("_") &&
				!Object.hasOwn(PAGES, name),
		);
		// A new folder under app/ is given its kind in PAGES, or it is not a page.
		expect(untold).toEqual([]);
		expect(Object.keys(PAGES).filter((name) => !ROUTES.includes(name))).toEqual(
			[],
		);
	});

	it("sorts addresses into the kinds of answer", () => {
		const kinds = {
			"/": "front",
			"/connect": "front",
			"/about": "reading",
			"/terms": "reading",
			"/privacy/": "reading",
			"/works/w1": "card",
			"/login": "person",
			"/join": "person",
			"/contact": "person",
			"/device": "person",
			"/oauth/consent": "person",
			"/auth/callback": "person",
			"/loans": "members",
			"/loans/l1": "members",
			"/shelf/add": "members",
			"/admin/tags": "members",
			"/settings": "members",
			"/works": "missing",
			"/works/w1/more": "missing",
			"/about/more": "missing",
			"/nothing-here": "missing",
			"/.env": "missing",
			"/wp-login.php": "missing",
			// A file's name with more after it than it takes: the app would
			// answer with its not-found page, drawn for whoever is signed in.
			"/about.md/x": "missing",
			"/llms.txt/x": "missing",
			"/works.md": "missing",
			"/works.md/w1/x": "missing",
			"/_x": "missing",
			"/__not-found": "missing",
			// Read as the router reads it: letter for letter, never decoded.
			"/%61bout": "missing",
			"/lo%61ns": "missing",
			"/%E0%A4%A": "missing",
			"/Loans": "missing",
		} as const;
		for (const [path, kind] of Object.entries(kinds))
			expect(kindOf(path, ROUTES), path).toBe(kind);
	});

	it("leaves alone what is not a page", () => {
		for (const path of [
			"/api/v1/works",
			"/.well-known/ard.json",
			"/llms.txt",
			"/auth.md",
			"/about.md",
			"/works.md/w1",
			"/robots.txt",
			"/favicon.ico",
			"/card.png",
			"/_next/static/x.js",
			"/__vinext/image",
			"/locale/he",
			"/logout",
			"/developers",
		])
			expect(kindOf(path, ROUTES), path).toBeNull();
	});
});

describe("a request that prefers Markdown", () => {
	it("gets the library's llms.txt at the front door", async () => {
		const inner = app();
		for (const path of ["/", "/connect"]) {
			const response = await ask(withMarkdown(inner, ROUTES), path);
			expect(response.status).toBe(200);
			expect(response.headers.get("content-type")).toBe(
				"text/markdown; charset=utf-8",
			);
			expect(response.headers.get("vary")).toContain("Accept");
			expect(response.headers.get("cache-control")).toBe("no-store");
			expect(response.headers.has("set-cookie")).toBe(false);
			expect(await response.text()).toBe("# Our Street Library\n");
		}
		expect(inner.asked.map((r) => new URL(r.url).pathname)).toEqual([
			"/llms.txt",
			"/llms.txt",
		]);
	});

	it("gets a reading page's own text", async () => {
		const inner = app();
		const response = await ask(withMarkdown(inner, ROUTES), "/terms");
		expect(response.status).toBe(200);
		expect(await response.text()).toBe("# Twin of /terms.md\n");
		expect(new URL(inner.asked[0]!.url).pathname).toBe("/terms.md");
	});

	it("gets a shared book's public card, or 404 when there is none", async () => {
		const inner = app((request) =>
			new URL(request.url).pathname === "/works.md/w1"
				? new Response("# The Hobbit\n")
				: new Response("no", { status: 404 }),
		);
		const handler = withMarkdown(inner, ROUTES);
		const found = await ask(handler, "/works/w1");
		expect(found.status).toBe(200);
		expect(await found.text()).toBe("# The Hobbit\n");
		const none = await ask(handler, "/works/w2");
		expect(none.status).toBe(404);
		expect(none.headers.get("content-type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(await none.text()).toContain("No such page here");
	});

	it("says there is no such book when the address of one cannot be read", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const handler = withMarkdown(
			app(() => new Response("Bad Request", { status: 400 })),
			ROUTES,
		);
		const response = await ask(handler, "/works/%E0%A4%A");
		expect(response.status).toBe(404);
		expect(await response.text()).toContain("No such page here");
		// Anybody can type such an address: it is nobody's failure.
		expect(logged).not.toHaveBeenCalled();
	});

	it("gets no page of the app's where an address under a file's name or the API has none", async () => {
		const inner = app(
			() =>
				new Response("<html>not found, with the member's shelves</html>", {
					status: 404,
					headers: { "content-type": "text/html; charset=utf-8" },
				}),
		);
		const handler = withMarkdown(inner, ROUTES);
		const response = await ask(handler, "/api/v1/no-such", {
			accept: "text/markdown",
			cookie: SESSION,
		});
		expect(response.status).toBe(404);
		expect(response.headers.get("content-type")).toBe(
			"text/markdown; charset=utf-8",
		);
		const text = await response.text();
		expect(text).toContain("No such page here");
		expect(text).not.toContain("shelves");
	});

	it("leaves the API's own answers alone, found or not", async () => {
		for (const status of [200, 404]) {
			const handler = withMarkdown(
				app(() => Response.json({ error: "not_found" }, { status })),
				ROUTES,
			);
			const response = await ask(handler, "/api/v1/works");
			expect(response.status).toBe(status);
			expect(await response.json()).toEqual({ error: "not_found" });
		}
	});

	it("tells nobody to index or guess the type of what it answers", async () => {
		const handler = withMarkdown(app(), ROUTES);
		for (const path of [
			"/",
			"/about",
			"/works/w1",
			"/loans",
			"/nothing-here",
		]) {
			const response = await ask(handler, path);
			expect(response.headers.get("x-robots-tag"), path).toBe(
				"noindex, nofollow",
			);
			expect(response.headers.get("x-content-type-options")).toBe("nosniff");
		}
	});

	it("carries nothing of the asker to the app: no cookie, no token", async () => {
		const inner = app();
		const handler = withMarkdown(inner, ROUTES);
		for (const path of ["/", "/about", "/works/w1"])
			await ask(handler, path, {
				accept: "text/markdown",
				cookie: SESSION,
				authorization: "Bearer secret",
			});
		expect(inner.asked).toHaveLength(3);
		for (const request of inner.asked) {
			expect(request.headers.has("cookie")).toBe(false);
			expect(request.headers.has("authorization")).toBe(false);
			expect(request.method).toBe("GET");
		}
	});

	it("is told a member's page needs a member, and the app is never asked", async () => {
		const inner = app();
		const handler = withMarkdown(inner, ROUTES);
		for (const path of ["/loans", "/loans/l1", "/admin/members", "/shelf"]) {
			const response = await ask(handler, path);
			expect(response.status, path).toBe(401);
			const text = await response.text();
			expect(text).toContain(`${ORIGIN}/llms.txt`);
			expect(text).toContain(`${ORIGIN}/auth.md`);
			expect(response.headers.get("vary")).toContain("Accept");
		}
		expect(inner.fetch).not.toHaveBeenCalled();
	});

	it("takes only the session's cookie for a session", async () => {
		const handler = withMarkdown(app(), ROUTES);
		for (const cookie of [
			"locale=he",
			"x__Host-session=abc",
			"__Host-session=",
		]) {
			const response = await ask(handler, "/loans", {
				accept: "text/markdown",
				cookie,
			});
			expect(response.status, cookie).toBe(401);
		}
		const signedIn = await ask(handler, "/loans", {
			accept: "text/markdown",
			cookie: "locale=he; __Host-session=abc",
		});
		expect(signedIn.status).toBe(406);
	});

	it("is pointed at the tools when a member is signed in, and still no page runs", async () => {
		const inner = app();
		const response = await ask(withMarkdown(inner, ROUTES), "/loans", {
			accept: "text/markdown",
			cookie: SESSION,
		});
		expect(response.status).toBe(406);
		const text = await response.text();
		expect(text).toContain("document.modelContext");
		expect(text).toContain(`${ORIGIN}/llms.txt`);
		expect(text).not.toContain("abc");
		expect(inner.fetch).not.toHaveBeenCalled();
	});

	it("is told a page for a person is for a person, and a sign-in link is not used up", async () => {
		const inner = app();
		const handler = withMarkdown(inner, ROUTES);
		for (const path of [
			"/login",
			"/join?token=t",
			"/contact",
			"/device",
			"/oauth/consent?x=1",
			"/auth/callback?token=secret",
		]) {
			const response = await ask(handler, path);
			expect(response.status, path).toBe(406);
			const text = await response.text();
			expect(text).toContain(`${ORIGIN}/auth.md`);
			expect(text).not.toContain("secret");
		}
		expect(inner.fetch).not.toHaveBeenCalled();
	});

	it("is told there is no such page, without the app", async () => {
		const inner = app();
		const response = await ask(withMarkdown(inner, ROUTES), "/wp-login.php");
		expect(response.status).toBe(404);
		expect(await response.text()).toContain("No such page here");
		expect(inner.fetch).not.toHaveBeenCalled();
	});

	it("gets one plain line and the same links when the answer cannot be written", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		for (const inner of [
			app(() => new Response("boom", { status: 500 })),
			app(() => {
				throw new Error("Network connection lost.");
			}),
		]) {
			const response = await ask(withMarkdown(inner, ROUTES), "/about");
			expect(response.status).toBe(500);
			expect(response.headers.get("content-type")).toBe(
				"text/markdown; charset=utf-8",
			);
			const text = await response.text();
			expect(text).not.toContain("boom");
			expect(text).toContain(`${ORIGIN}/llms.txt`);
		}
		expect(logged).toHaveBeenCalledTimes(2);
		expect(logged.mock.calls[0]![0]).toBe("markdown.failed reading");
	});

	it("says what it answered, by kind, and nothing of who asked", async () => {
		const logged = vi.mocked(console.log);
		const handler = withMarkdown(app(), ROUTES);
		await ask(handler, "/about");
		await ask(handler, "/loans/l1?x=1", {
			accept: "text/markdown",
			cookie: SESSION,
		});
		expect(logged.mock.calls.map((call) => call[0])).toEqual([
			{
				event: "markdown.answered",
				level: "info",
				kind: "reading",
				status: 200,
			},
			{
				event: "markdown.answered",
				level: "info",
				kind: "members",
				status: 406,
			},
		]);
	});

	it("answers HEAD with the same headers and no body", async () => {
		const response = await ask(
			withMarkdown(app(), ROUTES),
			"/loans",
			{ accept: "text/markdown" },
			"HEAD",
		);
		expect(response.status).toBe(401);
		expect(response.headers.get("content-type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(await response.text()).toBe("");
	});
});

describe("everyone else", () => {
	it("gets the page as before, told that the answer depends on Accept", async () => {
		const inner = app();
		const handler = withMarkdown(inner, ROUTES);
		const request = new Request(`${ORIGIN}/about`, {
			headers: { accept: BROWSER, cookie: SESSION },
		});
		const response = await handler.fetch(request, {}, ctx);
		expect(inner.asked[0]).toBe(request);
		expect(await response.text()).toBe("<html>page</html>");
		expect(response.headers.get("vary")).toContain("Accept");
		expect(response.headers.get("link")).toBe(
			'</about.md>; rel="alternate"; type="text/markdown"',
		);
	});

	it("is not sent to the Markdown of a page that was not found", async () => {
		const handler = withMarkdown(
			app(() => new Response("<html>gone</html>", { status: 404 })),
			ROUTES,
		);
		const response = await ask(handler, "/about", { accept: BROWSER });
		expect(response.status).toBe(404);
		expect(response.headers.get("link")).toBeNull();
		expect(response.headers.get("vary")).toContain("Accept");
	});

	it("names the Markdown of the front door and of a shared book", async () => {
		const handler = withMarkdown(app(), ROUTES);
		const link = async (path: string) =>
			(await ask(handler, path, { accept: BROWSER })).headers.get("link");
		expect(await link("/")).toBe(
			'</llms.txt>; rel="alternate"; type="text/markdown"',
		);
		expect(await link("/works/w%201")).toBe(
			'</works.md/w%201>; rel="alternate"; type="text/markdown"',
		);
		expect(await link("/loans")).toBeNull();
	});

	it("is not touched where there is no page, or no reading", async () => {
		const inner = app();
		const handler = withMarkdown(inner, ROUTES);
		const api = new Request(`${ORIGIN}/api/v1/works`, {
			headers: { accept: "text/markdown" },
		});
		const post = new Request(`${ORIGIN}/loans`, {
			method: "POST",
			headers: { accept: "text/markdown" },
		});
		for (const request of [api, post]) {
			const response = await handler.fetch(request, {}, ctx);
			expect(inner.asked.at(-1)).toBe(request);
			expect(response.headers.get("vary")).toBeNull();
		}
	});
});

/**
 * As the Worker stacks them (worker.ts): Markdown first, the edge's copy of
 * public pages behind it. A stored page is one address's answer to a plain
 * visit, so neither kind of reader may be handed the other's copy.
 */
describe("with the edge's copy of public pages behind it", () => {
	let store: Map<string, Response>;
	const waits: Promise<unknown>[] = [];
	const waiting = {
		waitUntil(promise: Promise<unknown>) {
			waits.push(promise);
		},
		passThroughOnException() {},
	} as unknown as ExecutionContext;

	beforeEach(() => {
		store = new Map();
		waits.length = 0;
		vi.stubGlobal("__BUILD_STAMP__", "b1");
		vi.stubGlobal("caches", {
			default: {
				match: async (key: Request) => store.get(key.url)?.clone(),
				put: async (key: Request, response: Response) => {
					store.set(key.url, response);
				},
			},
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	/** A public page and its twin, both of which the edge may keep. */
	const pages = () =>
		app((request) => {
			const twin = new URL(request.url).pathname.endsWith(".md");
			return new Response(twin ? "# About\n" : "<html>about</html>", {
				headers: {
					"content-type": twin
						? "text/markdown; charset=utf-8"
						: "text/html; charset=utf-8",
					"cache-control": "no-store",
					"cdn-cache-control": "max-age=3600",
				},
			});
		});
	const visit = async (
		handler: ReturnType<typeof withMarkdown>,
		accept: string,
	) => {
		const response = await handler.fetch(
			new Request(`${ORIGIN}/about`, { headers: { accept } }),
			{},
			waiting,
		);
		await Promise.all(waits);
		return response;
	};

	it("an agent is not handed the page stored for a browser", async () => {
		const handler = withMarkdown(withEdgeCache(pages()), ROUTES);
		expect(await (await visit(handler, BROWSER)).text()).toBe(
			"<html>about</html>",
		);
		const agent = await visit(handler, "text/markdown");
		expect(agent.headers.get("content-type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(await agent.text()).toBe("# About\n");
	});

	it("a browser is not handed the Markdown stored for an agent", async () => {
		const handler = withMarkdown(withEdgeCache(pages()), ROUTES);
		expect(await (await visit(handler, "text/markdown")).text()).toBe(
			"# About\n",
		);
		const browser = await visit(handler, BROWSER);
		expect(browser.headers.get("content-type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(await browser.text()).toBe("<html>about</html>");
		// The stored page still tells the browser where its Markdown is.
		const again = await visit(handler, BROWSER);
		expect(again.headers.get("x-cdl-cache")).toBe("hit");
		expect(again.headers.get("vary")).toContain("Accept");
		expect(again.headers.get("link")).toBe(
			'</about.md>; rel="alternate"; type="text/markdown"',
		);
	});

	it("an agent's answer is nobody's to keep, though its text came from the store", async () => {
		const inner = pages();
		const handler = withMarkdown(withEdgeCache(inner), ROUTES);
		await visit(handler, "text/markdown");
		const second = await visit(handler, "text/markdown");
		expect(second.headers.get("cache-control")).toBe("no-store");
		expect(await second.text()).toBe("# About\n");
		// The twin was written once; the second answer is the edge's copy.
		expect(inner.asked).toHaveLength(1);
	});
});
