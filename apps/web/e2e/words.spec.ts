import { test } from "@playwright/test";
import { LANGUAGES, LONG_PAGES, expectRecordedWords } from "./words.ts";

for (const name of LONG_PAGES) {
	for (const language of LANGUAGES) {
		test(`the ${name} page says what it said, ${language}`, async ({
			page,
		}) => {
			await expectRecordedWords(page, "books", name, language);
		});
	}
}
