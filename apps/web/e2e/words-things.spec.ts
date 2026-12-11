import { expect, test } from "@playwright/test";
import { CORE } from "./library.ts";
import { LANGUAGES, LONG_PAGES, expectRecordedWords } from "./words.ts";

/** The same pages in a library of things (the "things" project runs this last). */
const lends = (
	request: import("@playwright/test").APIRequestContext,
	type: string,
) => request.post(`${CORE}/v1/dev/library-type`, { data: { type } });

test.describe("a library of things", () => {
	test.beforeAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		expect((await lends(request, "things")).status()).toBe(204);
		await request.dispose();
	});

	test.afterAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		await lends(request, "books");
		await request.dispose();
	});

	for (const name of LONG_PAGES) {
		for (const language of LANGUAGES) {
			test(`the ${name} page says what it said, ${language}`, async ({
				page,
			}) => {
				await expectRecordedWords(page, "things", name, language);
			});
		}
	}
});
