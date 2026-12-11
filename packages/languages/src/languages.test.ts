import { expect, test } from "vitest";
import * as en from "./en/index.ts";
import * as he from "./he/index.ts";
import { languages, packs } from "./index.ts";

/**
 * The languages this codebase lists. The type check already holds a complete
 * language to every string; these say the same of the folders as they run.
 */
const complete = packs.complete;

test("a library of things changes words the interface has, and no others", () => {
	expect(Object.keys(en.things).length).toBeGreaterThan(0);
	expect(Object.keys(en.things).filter((key) => !(key in en.web))).toEqual([]);
});

/**
 * A legal page is one language's, whole. It is handed the library's name and
 * says who answers for the library in its own words; were the admin's title a
 * separate entry, a language with the terms and without the title would open
 * its terms in English.
 */
for (const [code, language] of Object.entries({ en, ...complete })) {
	test(`${code}'s terms and privacy notice name the library's admin themselves`, () => {
		const said = { library: "Our Street Library", contact: "x@example.org" };
		for (const page of [language.pages.terms, language.pages.privacy]) {
			const text = JSON.stringify(page.sections(said));
			expect(text).toContain("Our Street Library");
			expect(text).toContain("x@example.org");
			expect(text).not.toContain("undefined");
		}
		expect(Object.keys(language.pages)).not.toContain("operator");
	});
}

for (const [code, language] of Object.entries(complete)) {
	test(`${code} has every string English has`, () => {
		expect(Object.keys(en.web).filter((key) => !(key in language.web))).toEqual(
			[],
		);
	});

	test(`${code} says of things everything English says of things`, () => {
		expect(
			Object.keys(en.things).filter((key) => !(key in language.things)),
		).toEqual([]);
	});

	test(`${code} is in the list`, () => {
		expect(languages.codes).toContain(code);
	});
}

/**
 * The tags every library starts with have a row with an English and a Hebrew
 * label, and none in a language added later: the packs name them.
 */
for (const [code, language] of Object.entries(complete)) {
	test(`${code} names every tag a library starts with`, () => {
		expect(Object.keys(language.tags).sort()).toEqual(
			Object.keys(en.tags).sort(),
		);
		for (const name of Object.values(language.tags))
			expect(name.trim()).not.toBe("");
	});
}

test("a tag a library starts with is named by the packs when its row is not", () => {
	expect(languages.tag("genre:poetry", {}, ["he"])).toBe(
		he.tags["genre:poetry"],
	);
	expect(languages.tag("category:tools", {}, ["xx"])).toBe("Tools");
});

/**
 * A code is what an address, a cookie, a tag's label and an assistant's tool
 * all carry: small letters, with a hyphen before a region ("pt-br").
 */
test("every code is small letters, with a hyphen before a region", () => {
	for (const code of languages.codes)
		expect(code, code).toMatch(/^[a-z]{2,3}(-[a-z0-9]+)*$/);
});
