import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, test } from "vitest";
import {
	chosenLanguages,
	direction,
	drawable,
	isLocale,
	languageName,
	locales,
	offeredHere,
	otherLanguages,
} from "./i18n.ts";

const web = fileURLToPath(new URL("..", import.meta.url));

/** A made-up third language, each called by its own name. */
const name = (code: string) =>
	({ en: "English", he: "עברית", xx: "Xxish" })[code]!;

test("with two languages the switch offers the other one", () => {
	expect(otherLanguages("en", ["en", "he"], name)).toEqual([
		{ code: "he", name: "עברית", href: "/locale/he" },
	]);
	expect(otherLanguages("he", ["en", "he"], name)).toEqual([
		{ code: "en", name: "English", href: "/locale/en" },
	]);
});

test("with more it lists every other one, each by its own name", () => {
	expect(otherLanguages("he", ["en", "he", "xx"], name)).toEqual([
		{ code: "en", name: "English", href: "/locale/en" },
		{ code: "xx", name: "Xxish", href: "/locale/xx" },
	]);
});

test("a library in one language has no switch", () => {
	expect(otherLanguages("en", ["en"], name)).toEqual([]);
});

test("every language built names itself and says which way it reads", () => {
	for (const code of locales) {
		expect(languageName(code).length).toBeGreaterThan(0);
		expect(["ltr", "rtl"]).toContain(direction(code));
		expect(isLocale(code)).toBe(true);
	}
	expect(isLocale("xx")).toBe(false);
	expect(isLocale(undefined)).toBe(false);
	// A code nobody built reads as English does, and nothing fails.
	expect(direction("xx")).toBe("ltr");
});

test("a picture is drawn in a language the font can write, else the library's, else English", () => {
	const script = (code: string) =>
		({ en: "latin", he: "hebrew", xx: "other" })[code] ?? "latin";
	expect(drawable("he", "en", script)).toBe("he");
	expect(drawable("xx", "he", script)).toBe("he");
	expect(drawable("xx", "xx", script)).toBe("en");
});

/**
 * A language is a folder in packages/languages. The app asks that package for
 * a language's name, direction and script, and never names one itself: a page
 * that compares a code to "he" is a page a third language would not reach.
 */
test("the app names no language but the fallback", () => {
	const files: string[] = [];
	const walk = (folder: string) => {
		for (const entry of readdirSync(folder, { withFileTypes: true })) {
			const path = join(folder, entry.name);
			if (entry.isDirectory()) {
				if (
					!["__records__", "node_modules", ".next", "e2e"].includes(entry.name)
				)
					walk(path);
			} else if (
				/\.tsx?$/.test(entry.name) &&
				!/\.test\.tsx?$/.test(entry.name) &&
				entry.name !== "strings-samples.ts"
			)
				files.push(path);
		}
	};
	walk(join(web, "app"));
	walk(join(web, "lib"));
	files.push(join(web, "proxy.ts"));
	const naming = files
		.filter((file) => /["'`]he["'`]|עברית/.test(readFileSync(file, "utf8")))
		.map((file) => relative(web, file));
	expect(naming).toEqual([]);
});

describe("the languages an admin ticked", () => {
	it("are read one tick each", () => {
		expect(chosenLanguages(["en", "he"], "he")).toEqual({
			languages: ["en", "he"],
			error: null,
		});
	});

	it("are read from a page opened before there were ticks, which sent one list", () => {
		expect(chosenLanguages(["en,he"], "en")).toEqual({
			languages: ["en", "he"],
			error: null,
		});
	});

	it("say which rule was broken, so the admin is not left guessing", () => {
		expect(chosenLanguages([], "en").error).toBe("languages");
		expect(chosenLanguages([""], "en").error).toBe("languages");
		expect(chosenLanguages(["en"], "he").error).toBe("default");
	});
});

describe("what core says a library offers", () => {
	it("opens in an offered language when the default it names is not offered", () => {
		expect(offeredHere(["he"], "en")).toEqual({
			languages: ["he"],
			defaultLocale: "he",
		});
	});

	it("leaves out a language this build does not have", () => {
		expect(offeredHere(["en", "xx"], "xx")).toEqual({
			languages: ["en"],
			defaultLocale: "en",
		});
	});
});

test("every permission an assistant can ask for is described, in every language", async () => {
	const { SCOPES } = await import("@cdl/contracts");
	const { strings } = await import("./i18n.ts");
	for (const code of locales)
		for (const scope of SCOPES)
			expect(strings(code).scopes[scope], `${code} ${scope}`).toBeTruthy();
});
