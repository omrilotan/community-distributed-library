import { expect, test, type APIRequestContext } from "@playwright/test";
import { OWNER } from "./library.ts";

/**
 * A request that prefers Markdown is answered with Markdown, in English, and
 * never with a member's data: what anybody may read as its own text, and
 * everything else as a signpost to the tools. A browser never prefers it, so
 * every page is as it was.
 */
const BOOK = "/works/01J0SEEDWORK00000000000001";
const MARKDOWN = { accept: "text/markdown, text/html;q=0.9" };

async function markdown(
	request: APIRequestContext,
	path: string,
	headers: Record<string, string> = {},
) {
	const response = await request.get(path, {
		headers: { ...MARKDOWN, ...headers },
		maxRedirects: 0,
	});
	return {
		status: response.status(),
		type: response.headers()["content-type"],
		vary: response.headers()["vary"] ?? "",
		text: await response.text(),
	};
}

test.describe("Markdown for agents", () => {
	test.describe("asked by nobody", () => {
		test.use({ storageState: { cookies: [], origins: [] } });

		test("the front door is the library's llms.txt", async ({ request }) => {
			const llms = await (await request.get("/llms.txt")).text();
			for (const path of ["/", "/connect"]) {
				const answer = await markdown(request, path);
				expect(answer.status, path).toBe(200);
				expect(answer.type).toBe("text/markdown; charset=utf-8");
				expect(answer.vary).toContain("Accept");
				expect(answer.text).toBe(llms);
			}
			expect(llms).toContain("/about.md");
			// The invitation, in the words every other place uses.
			expect(llms).toContain(
				"Open source and in the public domain: no permission and no credit needed. Translations, ideas and fixes are welcome. Want something this project will not build? Take the code and build it.",
			);
		});

		test("the reading pages are their own text, in English whatever the cookie says", async ({
			request,
		}) => {
			for (const [path, heading] of [
				["/about", "# About"],
				["/terms", "# Terms"],
				["/privacy", "# Privacy"],
			] as const) {
				const answer = await markdown(request, path, {
					cookie: "locale=he",
				});
				expect(answer.status, path).toBe(200);
				expect(answer.type).toBe("text/markdown; charset=utf-8");
				expect(answer.text.startsWith(heading), path).toBe(true);
				expect(answer.text).toMatch(/\n## /);
				expect(answer.text).not.toMatch(/<[a-z]+[ >]|[֐-׿]/);
				// The same text at its own address, for whoever asks for the file.
				const twin = await request.get(`${path}.md`);
				expect(twin.status()).toBe(200);
				expect(await twin.text()).toBe(answer.text);
			}
		});

		test("a shared book is its public card, with nobody in it", async ({
			request,
		}) => {
			const answer = await markdown(request, BOOK);
			expect(answer.status).toBe(200);
			expect(answer.text).toMatch(/^# .+\n/);
			expect(answer.text).toContain("Joining is by invitation.");
			expect(answer.text).toContain("/llms.txt");
			expect(answer.text).not.toMatch(/Dana|Sam\b|@example\.com|metres|\bkm\b/);

			const none = await markdown(request, "/works/01J0NOSUCHWORK000000000000");
			expect(none.status).toBe(404);
			expect(none.type).toBe("text/markdown; charset=utf-8");
			expect(none.text).toContain("No such page here");
		});

		test("a member's page says it needs a member", async ({ request }) => {
			for (const path of ["/loans", "/shelf", "/settings", "/admin/members"]) {
				const answer = await markdown(request, path);
				expect(answer.status, path).toBe(401);
				expect(answer.type).toBe("text/markdown; charset=utf-8");
				expect(answer.text).toContain("/auth.md");
			}
		});

		test("a page for a person says so, and an address with no page says that", async ({
			request,
		}) => {
			for (const path of ["/login", "/join", "/contact", "/device"]) {
				const answer = await markdown(request, path);
				expect(answer.status, path).toBe(406);
				expect(answer.text).toContain("# For a person");
			}
			const none = await markdown(request, "/no-such-page");
			expect(none.status).toBe(404);
			expect(none.text).toContain("No such page here");
		});

		test("an odd address gets the same plain 404, never a page", async ({
			request,
		}) => {
			for (const path of [
				"/about.md/x",
				"/llms.txt/x",
				"/works.md",
				"/_x",
				"/api/no-such-thing",
				"/%61bout",
				"/works/%E0%A4%A",
				"/Loans",
			]) {
				const answer = await markdown(request, path, {
					cookie: "__Host-session=not-a-real-session",
				});
				expect(answer.status, path).toBe(404);
				expect(answer.type, path).toBe("text/markdown; charset=utf-8");
				expect(answer.text, path).toContain("No such page here");
			}
		});

		test("the API and the discovery files are as they were", async ({
			request,
		}) => {
			const api = await request.get("/api/v1/openapi.json", {
				headers: MARKDOWN,
			});
			expect(api.headers()["content-type"]).toContain("json");
			const card = await request.get("/.well-known/mcp/server-card.json", {
				headers: MARKDOWN,
			});
			expect(card.headers()["content-type"]).toContain("json");
		});
	});

	test("a signed-in member's page points at the tools, and shows nothing of theirs", async ({
		request,
	}) => {
		for (const path of ["/loans", "/shelf", "/settings"]) {
			const answer = await markdown(request, path);
			expect(answer.status, path).toBe(406);
			expect(answer.text).toContain("document.modelContext");
			expect(answer.text).not.toContain(OWNER.email);
			expect(answer.text).not.toMatch(/sam@example\.com|Sam\b/);
		}
	});

	test("a browser gets the page it always got, told the answer depends on Accept", async ({
		page,
	}) => {
		const response = await page.goto("/about");
		expect(response!.status()).toBe(200);
		expect(response!.headers()["content-type"]).toContain("text/html");
		expect(response!.headers()["vary"] ?? "").toContain("Accept");
		expect(response!.headers()["link"] ?? "").toContain(
			'</about.md>; rel="alternate"; type="text/markdown"',
		);
		await expect(page.locator("h1")).toBeVisible();
	});
});
