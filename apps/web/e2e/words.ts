import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";

/**
 * The long pages, word for word. Their text is prose written per language
 * inside the pages, out of reach of lib/strings-record.test.ts, so it is
 * recorded here: what `main` says, with every number turned to 0 (counts and
 * dates move, the words around them do not).
 *
 * To record a deliberate change, delete the file and run with RECORD=1.
 */
export const LONG_PAGES = ["about", "connect", "terms", "privacy"] as const;
export const LANGUAGES = ["en", "he"] as const;

const recorded = (type: string, page: string, language: string) =>
	fileURLToPath(
		new URL(
			`./fixtures/words/${type}/${page}.${language}.txt`,
			import.meta.url,
		),
	);

export async function expectRecordedWords(
	page: Page,
	type: "books" | "things",
	name: (typeof LONG_PAGES)[number],
	language: (typeof LANGUAGES)[number],
): Promise<void> {
	await page.goto(`/${name}?lang=${language}`);
	const text = await page
		.locator("main")
		.evaluate((main) => (main as HTMLElement).innerText);
	const words =
		text
			.split("\n")
			.map((line) => line.replace(/\s+/g, " ").trim())
			.filter(Boolean)
			.join("\n")
			.replace(/\d+/g, "0") + "\n";
	const file = recorded(type, name, language);
	if (!existsSync(file)) {
		expect(
			process.env.RECORD,
			`${file} is missing: run with RECORD=1 to write it`,
		).toBeTruthy();
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, words);
		return;
	}
	expect(words).toBe(readFileSync(file, "utf8"));
}
