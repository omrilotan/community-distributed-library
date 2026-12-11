import type { Meta } from "./en/meta.ts";
import type { Pages } from "./en/pages.ts";
import type { Things } from "./en/things.ts";
import type { Web } from "./en/web.ts";

/** A language with every word: the shape of a folder under src/. */
export interface Pack<W, T, G> {
	meta: Meta;
	web: W;
	things: T;
	pages: G;
}

/**
 * Words with any of them left out. A table of names (conditions, statuses)
 * may leave out any name; a string, a list or a sentence-maker is there whole
 * or not at all.
 */
export type Loose<W> = {
	[K in keyof W]?: W[K] extends
		string | readonly unknown[] | ((...args: never[]) => unknown)
		? W[K]
		: Partial<W[K]>;
};

/** A language still being translated: what it lacks is said in English. */
export interface PartialPack<W, T, G> {
	meta: Meta;
	web?: Loose<W>;
	things?: Loose<T>;
	/** Each long page whole, or not at all. */
	pages?: Partial<G>;
}

export type Language = Pack<Web, Things, Pages>;
export type PartialLanguage = PartialPack<Web, Things, Pages>;

/** The fallback's code. English is always whole, and always there. */
const FALLBACK = "en";

export interface Languages<W, G, Code extends string> {
	/** "en" first, then the complete languages, then the partial ones. */
	codes: readonly Code[];
	/** A language nobody listed is English. */
	meta(code: string): Meta;
	/** Whether the language is listed as partial: some of it is said in English. */
	partial(code: string): boolean;
	/** The words for a library of books, or of things. */
	web(code: string, type: "books" | "things"): W;
	/** The long pages: each one the language's own, or English, whole. */
	pages(code: string): G;
}

/**
 * The list of languages a codebase speaks, over any shape of words (the tests
 * use a small one). A complete language is checked by the compiler to have
 * every string; a partial one falls back to English one string at a time.
 *
 * In a library of things the order is: English, the language, English said
 * of things, the language said of things; a table of names is laid one name
 * at a time. So a language that has translated "Add a book" and not yet "Add
 * a thing" says the second in English, rather than speak of books in a
 * library that has none.
 *
 * A long page is never mixed: it is the language's own, or English.
 */
export function defineOver<
	W extends object,
	T extends Loose<W>,
	G extends object,
>() {
	return <
		const C extends Record<string, Pack<W, T, G>>,
		const P extends Record<string, PartialPack<W, T, G>>,
	>(list: {
		fallback: Pack<W, T, G>;
		complete: C;
		partial: P;
	}): Languages<
		W,
		G,
		typeof FALLBACK | (keyof C & string) | (keyof P & string)
	> => {
		const listed = new Map<string, PartialPack<W, T, G>>();
		for (const [code, pack] of [
			...Object.entries(list.complete),
			...Object.entries(list.partial),
		]) {
			if (code === FALLBACK || listed.has(code)) {
				throw new Error(`The language "${code}" is listed twice.`);
			}
			listed.set(code, pack);
		}
		// Whatever a caller passes, only the listed languages are kept: a code
		// nobody listed is English, and takes no room of its own.
		const known = (code: string) => (listed.has(code) ? code : FALLBACK);
		const merged = new Map<string, W>();
		const paged = new Map<string, G>();
		return {
			codes: [FALLBACK, ...listed.keys()] as (
				typeof FALLBACK | (keyof C & string) | (keyof P & string)
			)[],
			meta: (code) => listed.get(code)?.meta ?? list.fallback.meta,
			partial: (code) => Object.hasOwn(list.partial as object, code),
			web(code, type) {
				const key = `${known(code)}:${type}`;
				const kept = merged.get(key);
				if (kept) return kept;
				const pack = listed.get(code);
				const words = [
					pack?.web,
					...(type === "things" ? [list.fallback.things, pack?.things] : []),
				].reduce<object>(over, list.fallback.web) as W;
				merged.set(key, words);
				return words;
			},
			pages(code) {
				const key = known(code);
				const kept = paged.get(key);
				if (kept) return kept;
				const pages = { ...list.fallback.pages, ...listed.get(code)?.pages };
				paged.set(key, pages);
				return pages;
			},
		};
	};
}

const isTable = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Lays `top` over `base`: a table of names one name at a time, the rest whole. */
function over(base: object, top: object | undefined): object {
	if (!top) return base;
	const out: Record<string, unknown> = { ...base };
	for (const [key, value] of Object.entries(top)) {
		const under = out[key];
		out[key] =
			isTable(value) && isTable(under) ? { ...under, ...value } : value;
	}
	return out;
}

/** The list over the app's own words. */
export const define = defineOver<Web, Things, Pages>();
