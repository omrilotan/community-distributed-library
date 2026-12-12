import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Other Workers write addresses of this app as text: core in the link of
 * an email or a notice, mcp on the way to the consent page. Nothing but
 * this test ties those to the folders under app/, so a page that is moved
 * or renamed fails here, not in a member's inbox.
 */
const services = new URL("../../../services/", import.meta.url);
const app = new URL("../app/", import.meta.url);

function sources(dir: URL): URL[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory()
			? sources(new URL(`${entry.name}/`, dir))
			: /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)
				? [new URL(entry.name, dir)]
				: [],
	);
}

const LINKS = [
	// `${env.APP_URL}/loans/${id}`
	/APP_URL\}\/([\w.-]+)/g,
	// new URL("/oauth/consent", env.APP_URL)
	/new URL\(\s*"\/([\w.-]+)[^"]*",\s*(?:\w+\.)*APP_URL\)/g,
];

describe("an address another Worker writes", () => {
	const found = readdirSync(services).flatMap((name) => {
		const src = new URL(`${name}/src/`, services);
		if (!existsSync(src)) return [];
		return sources(src).flatMap((file) => {
			const text = readFileSync(file, "utf8");
			return LINKS.flatMap((pattern) =>
				[...text.matchAll(pattern)].map((match) => ({
					from: file.pathname.slice(services.pathname.length),
					first: match[1]!,
				})),
			);
		});
	});

	it("is found, in core and in mcp", () => {
		const from = new Set(found.map((link) => link.from.split("/")[0]));
		expect(from).toContain("core");
		expect(from).toContain("mcp");
	});

	it("leads to a page or a file of this app", () => {
		const missing = found.filter(
			(link) => !existsSync(new URL(link.first, app)),
		);
		expect(missing).toEqual([]);
	});
});
