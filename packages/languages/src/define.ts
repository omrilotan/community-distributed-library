import type { Meta } from "./en/meta.ts";
import type { Things } from "./en/things.ts";
import type { Web } from "./en/web.ts";

/** A language with every word: the shape of a folder under src/. */
export interface Pack<W, T> {
	meta: Meta;
	web: W;
	things: T;
}

/** A language still being translated: what it lacks is said in English. */
export interface PartialPack<W, T> {
	meta: Meta;
	web?: Partial<W>;
	things?: Partial<T>;
}

export type Language = Pack<Web, Things>;
export type PartialLanguage = PartialPack<Web, Things>;

/** The fallback's code. English is always whole, and always there. */
const FALLBACK = "en";

export interface Languages<W, Code extends string> {
	/** "en" first, then the complete languages, then the partial ones. */
	codes: readonly Code[];
	/** A language nobody listed is English. */
	meta(code: string): Meta;
	/** The words for a library of books, or of things. */
	web(code: string, type: "books" | "things"): W;
}

/**
 * The list of languages a codebase speaks, over any shape of words (the tests
 * use a small one). A complete language is checked by the compiler to have
 * every string; a partial one falls back to English one string at a time.
 *
 * In a library of things the order is: English, the language, English said
 * of things, the language said of things. So a language that has translated
 * "Add a book" and not yet "Add a thing" says the second in English, rather
 * than speak of books in a library that has none.
 */
export function defineOver<W extends object, T extends Partial<W>>() {
	return <
		const C extends Record<string, Pack<W, T>>,
		const P extends Record<string, PartialPack<W, T>>,
	>(list: {
		fallback: Pack<W, T>;
		complete: C;
		partial: P;
	}): Languages<
		W,
		typeof FALLBACK | (keyof C & string) | (keyof P & string)
	> => {
		const listed = new Map<string, PartialPack<W, T>>();
		for (const [code, pack] of [
			...Object.entries(list.complete),
			...Object.entries(list.partial),
		]) {
			if (code === FALLBACK || listed.has(code)) {
				throw new Error(`The language "${code}" is listed twice.`);
			}
			listed.set(code, pack);
		}
		const merged = new Map<string, W>();
		return {
			codes: [FALLBACK, ...listed.keys()] as (
				typeof FALLBACK | (keyof C & string) | (keyof P & string)
			)[],
			meta: (code) => listed.get(code)?.meta ?? list.fallback.meta,
			web(code, type) {
				const key = `${code}:${type}`;
				const known = merged.get(key);
				if (known) return known;
				const pack = listed.get(code);
				const words = {
					...list.fallback.web,
					...pack?.web,
					...(type === "things"
						? { ...list.fallback.things, ...pack?.things }
						: {}),
				} as W;
				merged.set(key, words);
				return words;
			},
		};
	};
}

/** The list over the app's own words. */
export const define = defineOver<Web, Things>();
