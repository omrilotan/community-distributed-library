import { expect, test } from "vitest";
import type { LibraryType } from "@cdl/contracts";
import { locales, strings, type Locale } from "./i18n.ts";
import { rememberLibraryType } from "./library-type.ts";
import { samples } from "./strings-samples.ts";

/**
 * Every word the app can show, written down: each plain string, and each
 * sentence-making string for the arguments in strings-samples.ts. The files in
 * __records__ are what members read today; a change to one is a change to what
 * they read, and shows in review as exactly that.
 *
 * To record a deliberate change: `npm t -w @cdl/web -- strings-record -u`.
 */
function record(locale: Locale, type: LibraryType): Record<string, unknown> {
	rememberLibraryType(type);
	const words = strings(locale) as unknown as Record<string, unknown>;
	const calls = samples as unknown as Record<string, unknown[][]>;
	const out: Record<string, unknown> = {};
	for (const key of Object.keys(words).sort()) {
		const word = words[key];
		if (typeof word !== "function") {
			out[key] = word;
			continue;
		}
		const said: Record<string, unknown> = {};
		for (const args of calls[key] ?? []) {
			said[JSON.stringify(args)] = (word as (...a: unknown[]) => unknown)(
				...args,
			);
		}
		out[key] = said;
	}
	return out;
}

for (const type of ["books", "things"] as const) {
	for (const locale of locales) {
		test(`every string, ${type}, ${locale}`, async () => {
			const text = JSON.stringify(record(locale, type), null, "\t") + "\n";
			await expect(text).toMatchFileSnapshot(
				`./__records__/strings.${type}.${locale}.json`,
			);
			rememberLibraryType("books");
		});
	}
}

test("every sentence-making string has samples to record", () => {
	const words = strings("en") as unknown as Record<string, unknown>;
	const calls = samples as unknown as Record<string, unknown[][]>;
	const without = Object.keys(words).filter(
		(key) => typeof words[key] === "function" && !calls[key]?.length,
	);
	expect(without).toEqual([]);
});
