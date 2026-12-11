import type { Emails } from "./en/emails.ts";
import type { Meta } from "./en/meta.ts";
import type { Pages } from "./en/pages.ts";
import type { Things } from "./en/things.ts";
import type { Web } from "./en/web.ts";

/** A language with every word: the shape of a folder under src/. */
export interface Pack<W, T, G, E = object> {
	meta: Meta;
	web: W;
	things: T;
	pages: G;
	/** The words of each message the library sends, by the message's kind. */
	emails: E;
	/**
	 * The tags every library starts with, by slug, and their groups, by id.
	 * A language without a name for one leaves it to the tag's own labels.
	 */
	tags?: Readonly<Record<string, string>>;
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
export interface PartialPack<W, T, G, E = object> {
	meta: Meta;
	web?: Loose<W>;
	things?: Loose<T>;
	/** Each long page whole, or not at all. */
	pages?: Partial<G>;
	/** Each message whole, or not at all: an email is never in two languages. */
	emails?: Partial<E>;
	tags?: Readonly<Record<string, string>>;
}

export type Language = Pack<Web, Things, Pages, Emails>;
export type PartialLanguage = PartialPack<Web, Things, Pages, Emails>;

/** The fallback's code. English is always whole, and always there. */
const FALLBACK = "en";

export interface Languages<W, G, Code extends string, E = object> {
	/** "en" first, then the complete languages, then the partial ones. */
	codes: readonly Code[];
	/** A language nobody listed is English. */
	meta(code: string): Meta;
	/** Whether the language is listed as partial: some of it is said in English. */
	partial(code: string): boolean;
	/** The words for a library of books, or of things. */
	/**
	 * Which words a partial language says itself, by name: its strings (of
	 * books, and those it says differently of things), its long pages and its
	 * messages. `null` for a language that says everything. What a record of
	 * a partial language keeps, so that a change to the English words is not
	 * a change to it.
	 */
	own(code: string): {
		web: string[];
		things: string[];
		pages: string[];
		emails: string[];
	} | null;
	web(code: string, type: "books" | "things"): W;
	/** The long pages: each one the language's own, or English, whole. */
	pages(code: string): G;
	/**
	 * What to call a tag or a tag group (`key`: its slug or id), given the
	 * labels its row has, keyed by language. `wanted` is whose languages to
	 * try, in order: the reader's, then the library's. For each, and then for
	 * English: the row's label, else the name that language gives a tag every
	 * library starts with. Then any label the row has; then the key itself.
	 */
	tag(
		key: string,
		labels: Readonly<Record<string, string>>,
		wanted: readonly string[],
	): string;
	/**
	 * The words of one message (`kind`), and the language they are in: the
	 * language asked for when it has that message, else English. `code` is what
	 * the email then says of itself (its `lang`, its direction), so a message a
	 * language has not translated yet is English all through, never half.
	 */
	email<K extends keyof E>(code: string, kind: K): { code: Code; say: E[K] };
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
 * A long page is never mixed: it is the language's own, or English. Nor is
 * a message: each is the language's own, or English.
 */
export function defineOver<
	W extends object,
	T extends Loose<W>,
	G extends object,
	E extends object = object,
>() {
	return <
		const C extends Record<string, Pack<W, T, G, E>>,
		const P extends Record<string, PartialPack<W, T, G, E>>,
	>(list: {
		fallback: Pack<W, T, G, E>;
		complete: C;
		partial: P;
	}): Languages<
		W,
		G,
		typeof FALLBACK | (keyof C & string) | (keyof P & string),
		E
	> => {
		type Code = typeof FALLBACK | (keyof C & string) | (keyof P & string);
		const listed = new Map<string, PartialPack<W, T, G, E>>();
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
			own(code) {
				if (!Object.hasOwn(list.partial as object, code)) return null;
				const pack = listed.get(code);
				const said = (table: object | undefined) =>
					Object.entries(table ?? {})
						.filter(([, value]) => !blank(value))
						.map(([name]) => name);
				return {
					web: said(pack?.web),
					things: said(pack?.things),
					pages: said(pack?.pages),
					emails: said(pack?.emails),
				};
			},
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
			tag(key, labels, wanted) {
				// Only a table's own entries: a tag may be named "constructor".
				const said = (table: object | undefined, name: string) => {
					const text =
						table && Object.hasOwn(table, name)
							? (table as Record<string, unknown>)[name]
							: undefined;
					return typeof text === "string"
						? text.trim() || undefined
						: undefined;
				};
				for (const code of [...wanted, FALLBACK]) {
					const pack = code === FALLBACK ? list.fallback : listed.get(code);
					const name = said(labels, code) ?? said(pack?.tags, key);
					if (name) return name;
				}
				return (
					Object.keys(labels)
						.map((code) => said(labels, code))
						.find(Boolean) ?? key
				);
			},
			email(code, kind) {
				const own = listed.get(code)?.emails;
				// Only a folder's own entries: a kind may be named "constructor".
				if (own && Object.hasOwn(own, kind) && own[kind])
					return { code: code as Code, say: own[kind] };
				return {
					code: FALLBACK,
					say: (Object.hasOwn(list.fallback.emails, kind)
						? list.fallback.emails[kind]
						: undefined) as E[typeof kind],
				};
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

/** Nothing said: no value, a string of spaces, or a list with nothing in it. */
export const blank = (value: unknown): boolean =>
	value === undefined ||
	value === null ||
	(typeof value === "string" && value.trim() === "") ||
	(Array.isArray(value) && value.length === 0);

/** Lays `top` over `base`: a table of names one name at a time, the rest whole. */
function over(base: object, top: object | undefined): object {
	if (!top) return base;
	const out: Record<string, unknown> = { ...base };
	for (const [key, value] of Object.entries(top)) {
		// Left blank is left out: said by what lies under it.
		if (blank(value)) continue;
		const under = out[key];
		out[key] =
			isTable(value) && isTable(under)
				? {
						...under,
						...Object.fromEntries(
							Object.entries(value).filter(([, name]) => !blank(name)),
						),
					}
				: value;
	}
	return out;
}

/** The list over the app's own words. */
export const define = defineOver<Web, Things, Pages, Emails>();
