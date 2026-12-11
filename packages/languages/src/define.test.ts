import { expect, test } from "vitest";
import { defineOver, type Loose } from "./define.ts";

/**
 * The rules of falling back, on two made-up packs: what the interface says
 * (`web`) and what a library of things says differently (`things`).
 */
const english = {
	meta: { name: "English", dir: "ltr" as const },
	web: { greeting: "Hello", bye: "Bye", kinds: { new: "new", worn: "worn" } },
	things: { greeting: "Hello, thing", kinds: { worn: "well used" } },
};
type Web = typeof english.web;
type Things = Loose<Web>;
const hebrew = {
	meta: { name: "עברית", dir: "rtl" as const },
	web: {
		greeting: "שלום",
		bye: "להתראות",
		kinds: { new: "חדש", worn: "משומש" },
	},
	things: { greeting: "שלום, חפץ", kinds: { worn: "בשימוש" } },
};
const made = { name: "Made up", dir: "ltr" as const };

const list = (partial: { web?: Loose<Web>; things?: Things }) =>
	defineOver<Web, Things>()({
		fallback: english,
		complete: { he: hebrew },
		partial: { xx: { meta: made, ...partial } },
	});

test("a partial language falls back to English one string at a time", () => {
	const languages = list({ web: { bye: "Xx" } });
	expect(languages.web("xx", "books")).toEqual({
		greeting: "Hello",
		bye: "Xx",
		kinds: { new: "new", worn: "worn" },
	});
});

test("a table of names falls back to English one name at a time", () => {
	const languages = list({ web: { kinds: { new: "Xx" } } });
	expect(languages.web("xx", "books").kinds).toEqual({
		new: "Xx",
		worn: "worn",
	});
});

test("a library of things says the English things wording before a translated book wording", () => {
	const languages = list({ web: { greeting: "Xx" } });
	expect(languages.web("xx", "things").greeting).toBe("Hello, thing");
});

test("a library of things changes only the names it says differently", () => {
	const languages = list({ web: { kinds: { new: "Xx", worn: "Xx worn" } } });
	expect(languages.web("en", "things").kinds).toEqual({
		new: "new",
		worn: "well used",
	});
	expect(languages.web("xx", "things").kinds).toEqual({
		new: "Xx",
		worn: "well used",
	});
	expect(languages.web("en", "books").kinds).toEqual(english.web.kinds);
});

test("a translated things wording wins in a library of things", () => {
	const languages = list({ things: { greeting: "Xx, thing" } });
	expect(languages.web("xx", "things").greeting).toBe("Xx, thing");
	expect(languages.web("xx", "books").greeting).toBe("Hello");
});

test("a complete language says its own words, of books and of things", () => {
	const languages = list({});
	expect(languages.web("he", "books").greeting).toBe("שלום");
	expect(languages.web("he", "things")).toEqual({
		greeting: "שלום, חפץ",
		bye: "להתראות",
		kinds: { new: "חדש", worn: "בשימוש" },
	});
});

test("a language nobody listed is English", () => {
	const languages = list({});
	expect(languages.web("zz", "books")).toEqual(english.web);
	expect(languages.web("zz", "things").greeting).toBe("Hello, thing");
	expect(languages.meta("zz")).toEqual(english.meta);
});

test("the codes list English first, then the complete ones, then the partial", () => {
	const languages = list({});
	expect(languages.codes).toEqual(["en", "he", "xx"]);
	expect(languages.meta("he").dir).toBe("rtl");
	expect(languages.meta("xx").name).toBe("Made up");
});

test("the same words are handed out each time, not merged again", () => {
	const languages = list({});
	expect(languages.web("he", "things")).toBe(languages.web("he", "things"));
});

test("lists and sentence-makers are taken whole, never mixed", () => {
	const words = {
		meta: english.meta,
		web: { steps: ["one", "two"], count: (n: number) => `${n} books` },
		things: {},
	};
	const languages = defineOver<typeof words.web, Loose<typeof words.web>>()({
		fallback: words,
		complete: {},
		partial: { xx: { meta: made, web: { steps: ["uno"] } } },
	});
	expect(languages.web("xx", "books").steps).toEqual(["uno"]);
	expect(languages.web("xx", "books").count(2)).toBe("2 books");
});

test("a language listed as complete must have every string", () => {
	defineOver<Web, Things>()({
		fallback: english,
		complete: {
			he: {
				meta: hebrew.meta,
				// @ts-expect-error a complete language lacks `bye`
				web: { greeting: "שלום", kinds: hebrew.web.kinds },
				things: {},
			},
		},
		partial: {},
	});
});

test("English cannot be listed a second time", () => {
	expect(() =>
		defineOver<Web, Things>()({
			fallback: english,
			complete: { en: hebrew },
			partial: {},
		}),
	).toThrow(/en/);
});
