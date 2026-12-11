import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { languages } from "@cdl/languages";

/**
 * Two promises about where the words are. They are made on the server and
 * sent as HTML: no language's words ship to the browser, so adding a language
 * costs a reader nothing. And the app's strings file knows no language by
 * name: a language is a folder in @cdl/languages, not a branch here.
 */
const web = fileURLToPath(new URL("..", import.meta.url));

function sources(folder: string): string[] {
	return readdirSync(join(web, folder), { withFileTypes: true }).flatMap(
		(entry) => {
			const path = join(folder, entry.name);
			if (entry.isDirectory()) return sources(path);
			return /\.tsx?$/.test(entry.name) ? [path] : [];
		},
	);
}

const read = (path: string) => readFileSync(join(web, path), "utf8");

/** Source with its comments taken out, so a comment may name what code may not. */
const code = (source: string) =>
	source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** The imports of a file that bring in more than types: [what, from where]. */
function valueImports(source: string): [string, string][] {
	const found: [string, string][] = [];
	const imports = /import\s+(type\s+)?([^;]*?)\s+from\s+"([^"]+)"/g;
	for (const [, typeOnly, what = "", from = ""] of code(source).matchAll(
		imports,
	)) {
		if (typeOnly) continue;
		const named = what.match(/\{([^}]*)\}/)?.[1];
		const values = named
			? named
					.split(",")
					.map((name) => name.trim())
					.filter((name) => name && !name.startsWith("type "))
			: [what];
		if (values.length) found.push([values.join(", "), from]);
	}
	return found;
}

test("no file that runs in the browser imports any language's words", () => {
	const browser = [...sources("app"), ...sources("lib")].filter((path) =>
		/^\s*["']use client["']/.test(code(read(path))),
	);
	expect(browser.length).toBeGreaterThan(10);
	const importing = browser.flatMap((path) =>
		valueImports(read(path))
			.filter(
				([, from]) => from === "@cdl/languages" || /(^|\/)i18n\.ts$/.test(from),
			)
			.map(([what, from]) => `${path} imports ${what} from ${from}`),
	);
	expect(importing).toEqual([]);
});

test("the check on imports sees a value among types", () => {
	const source = `
		import type { Strings } from "../lib/i18n.ts";
		import { type Locale } from "../lib/i18n.ts";
		import { strings, type Locale } from "../lib/i18n.ts";
		// import { pages } from "../lib/i18n.ts";
	`;
	expect(valueImports(source)).toEqual([["strings", "../lib/i18n.ts"]]);
});

test("the strings file names no language", () => {
	const named = languages.codes.filter((language) =>
		new RegExp(`["'\`]${language}["'\`]`).test(code(read("lib/i18n.ts"))),
	);
	expect(named).toEqual([]);
});

test("the error page's last-resort English is the English error page", () => {
	const page = read("app/error.tsx");
	for (const word of Object.values(languages.pages("en").error)) {
		expect(page).toContain(JSON.stringify(word));
	}
});
