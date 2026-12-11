/**
 * The codes of the languages this code base builds, with no words: what
 * contracts, core and the scripts read to know whether "he" is a language
 * here, without carrying every string a page says.
 *
 * Adding a language: its folder, a line in index.ts, and its code here. A
 * test fails when the two lists differ.
 */
export const codes = ["en", "he"] as const;

export type Code = (typeof codes)[number];

/** English: always built, and what is said when nothing else can be. */
export const FALLBACK = "en";

/** Whether this is a language built here (or in `built`, for a test). */
export function isCode(
	value: unknown,
	built: readonly string[] = codes,
): value is Code {
	return typeof value === "string" && built.includes(value);
}

/**
 * What a library offers, settled against what is built: a language somebody
 * stored and this code base no longer builds is left out, and nothing fails.
 * Never empty, in the order the languages are built, and the default is one
 * of them: the one preferred if it is offered, else the first.
 */
export function settle(
	stored: readonly string[],
	preferred: string | null | undefined,
	built: readonly string[] = codes,
): { languages: string[]; defaultLocale: string } {
	const offered = built.filter((code) => stored.includes(code));
	const languages = offered.length ? offered : [FALLBACK];
	return {
		languages,
		defaultLocale:
			preferred && languages.includes(preferred) ? preferred : languages[0]!,
	};
}

/**
 * The language to speak to someone: their own while the library offers it,
 * else the library's (`fallback`). A choice stored long ago can outlive the
 * language it names.
 */
export function speak(
	stored: string | null | undefined,
	offered: readonly string[],
	fallback: string,
): string {
	return stored && offered.includes(stored) ? stored : fallback;
}
