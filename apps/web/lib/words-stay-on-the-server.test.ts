import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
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

/**
 * What a file brings in that is more than types: [what, from where]. Imports,
 * re-exports, bare imports and import() all count.
 */
function valueImports(source: string): [string, string][] {
	const found: [string, string][] = [];
	const text = code(source);
	const named = /(?:import|export)\s+(type\s+)?([^;"]*?)\s+from\s+"([^"]+)"/g;
	for (const [, typeOnly, what = "", from = ""] of text.matchAll(named)) {
		if (typeOnly) continue;
		const braces = what.match(/\{([^}]*)\}/)?.[1];
		const values = braces
			? braces
					.split(",")
					.map((name) => name.trim())
					.filter((name) => name && !name.startsWith("type "))
			: [what];
		if (values.length) found.push([values.join(", "), from]);
	}
	for (const [, from = ""] of text.matchAll(/import\s*\(?\s*"([^"]+)"/g)) {
		found.push(["*", from]);
	}
	return found;
}

const WORDS = "lib/i18n.ts";
const isThePackage = (from: string) =>
	/^@cdl\/languages(\/|$)/.test(from) || from.includes("packages/languages/");

/** Where an import leads inside the web app; null for a package. */
function resolve(from: string, importer: string): string | null {
	if (from.startsWith("@/")) return from.slice(2);
	if (!from.startsWith(".")) return null;
	return posix.join(posix.dirname(importer), from);
}

/**
 * The files a browser file brings in, followed until one of them brings in
 * the words: the way there, or null. A helper with no "use client" of its own
 * is bundled for the browser all the same.
 */
function wayToWords(
	start: string,
	source: (path: string) => string | undefined,
): string[] | null {
	const seen = new Set([start]);
	const ways = [[start]];
	for (const way of ways) {
		const file = way[way.length - 1] ?? start;
		for (const [, from] of valueImports(source(file) ?? "")) {
			if (isThePackage(from)) return [...way, "@cdl/languages"];
			const next = resolve(from, file);
			if (!next || seen.has(next)) continue;
			if (next === WORDS) return [...way, next];
			seen.add(next);
			ways.push([...way, next]);
		}
	}
	return null;
}

const onDisk = (path: string) => {
	try {
		return read(path);
	} catch {
		return undefined;
	}
};

test("no file that runs in the browser brings in any language's words", () => {
	const browser = [...sources("app"), ...sources("lib")].filter((path) =>
		/^\s*["']use client["']/.test(code(read(path))),
	);
	expect(browser.length).toBeGreaterThan(10);
	const ways = browser
		.map((path) => wayToWords(path, onDisk))
		.filter((way) => way !== null)
		.map((way) => way.join(" → "));
	expect(ways).toEqual([]);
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

test("words reached through a helper are seen too", () => {
	const files: Record<string, string> = {
		"app/menu.tsx": `"use client";\nimport { label } from "../lib/label.ts";`,
		"lib/label.ts": `export { strings } from "./i18n.ts";`,
		"app/picker.tsx": `"use client";\nimport { pick } from "../lib/pick.ts";`,
		"lib/pick.ts": `import type { Strings } from "./i18n.ts";\nexport const pick = 1;`,
		"app/late.tsx": `"use client";\nconst words = () => import("@cdl/languages");`,
		"lib/i18n.ts": `import { languages } from "@cdl/languages";`,
	};
	const from = (path: string) => wayToWords(path, (file) => files[file]);
	expect(from("app/menu.tsx")).toEqual([
		"app/menu.tsx",
		"lib/label.ts",
		"lib/i18n.ts",
	]);
	expect(from("app/picker.tsx")).toBeNull();
	expect(from("app/late.tsx")).toEqual(["app/late.tsx", "@cdl/languages"]);
});

test("the walk follows the files on disk: a page made on the server reaches the words", () => {
	expect(wayToWords("app/terms/page.tsx", onDisk)).toEqual([
		"app/terms/page.tsx",
		"lib/i18n.ts",
	]);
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
