import { expect, test } from "vitest";
import * as en from "./en/index.ts";
import * as he from "./he/index.ts";
import { languages } from "./index.ts";

/**
 * The languages this codebase lists. The type check already holds a complete
 * language to every string; these say the same of the folders as they run.
 */
const complete = { he };

test("a library of things changes words the interface has, and no others", () => {
	expect(Object.keys(en.things).length).toBeGreaterThan(0);
	expect(Object.keys(en.things).filter((key) => !(key in en.web))).toEqual([]);
});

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
