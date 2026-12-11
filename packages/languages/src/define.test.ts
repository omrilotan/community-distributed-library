import { expect, test } from "vitest";
import { defineOver, type Loose } from "./define.ts";

/**
 * The rules of falling back, on two made-up packs: what the interface says
 * (`web`) and what a library of things says differently (`things`).
 */
const english = {
	meta: { name: "English", dir: "ltr" as const, script: "latin" as const },
	web: { greeting: "Hello", bye: "Bye", kinds: { new: "new", worn: "worn" } },
	things: { greeting: "Hello, thing", kinds: { worn: "well used" } },
	tags: { genre: "Genre", "genre:poetry": "Poetry" },
	emails: {
		hello: (name: string) => ({ subject: `Hello ${name}`, lead: "Come in." }),
		bye: () => ({ subject: "Goodbye", lead: "Come again." }),
	},
	pages: {
		terms: { title: "Terms", body: "Be kind." },
		privacy: { title: "Privacy", body: "We keep little." },
	},
};
type Web = typeof english.web;
type Things = Loose<Web>;
type Pages = typeof english.pages;
type Emails = typeof english.emails;
const hebrew = {
	meta: { name: "עברית", dir: "rtl" as const, script: "hebrew" as const },
	web: {
		greeting: "שלום",
		bye: "להתראות",
		kinds: { new: "חדש", worn: "משומש" },
	},
	things: { greeting: "שלום, חפץ", kinds: { worn: "בשימוש" } },
	tags: { genre: "ז׳אנר", "genre:poetry": "שירה" },
	emails: {
		hello: (name: string) => ({ subject: `שלום ${name}`, lead: "היכנסו." }),
		bye: () => ({ subject: "להתראות", lead: "בואו שוב." }),
	},
	pages: {
		terms: { title: "תנאים", body: "היו נדיבים." },
		privacy: { title: "פרטיות", body: "אנחנו שומרים מעט." },
	},
};
const made = { name: "Made up", dir: "ltr" as const, script: "latin" as const };

const list = (partial: {
	web?: Loose<Web>;
	things?: Things;
	pages?: Partial<Pages>;
	tags?: Record<string, string>;
	emails?: Partial<Emails>;
}) =>
	defineOver<Web, Things, Pages, Emails>()({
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

test("a long page is a language's own or English, whole, never a mix", () => {
	const terms = { title: "Xx terms", body: "Xx." };
	const languages = list({ pages: { terms } });
	expect(languages.pages("xx").terms).toBe(terms);
	expect(languages.pages("xx").privacy).toBe(english.pages.privacy);
	expect(languages.pages("he")).toEqual(hebrew.pages);
	expect(languages.pages("zz")).toEqual(english.pages);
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
	expect(languages.pages("he")).toBe(languages.pages("he"));
});

test("a language nobody listed is given English's own words, and nothing is kept for it", () => {
	const languages = list({});
	expect(languages.web("zz", "things")).toBe(languages.web("en", "things"));
	expect(languages.web("yy", "books")).toBe(languages.web("en", "books"));
	expect(languages.pages("zz")).toBe(languages.pages("en"));
});

test("lists and sentence-makers are taken whole, never mixed", () => {
	const words = {
		meta: english.meta,
		web: { steps: ["one", "two"], count: (n: number) => `${n} books` },
		things: {},
		pages: {},
		emails: {},
	};
	const languages = defineOver<
		typeof words.web,
		Loose<typeof words.web>,
		object
	>()({
		fallback: words,
		complete: {},
		partial: { xx: { meta: made, web: { steps: ["uno"] } } },
	});
	expect(languages.web("xx", "books").steps).toEqual(["uno"]);
	expect(languages.web("xx", "books").count(2)).toBe("2 books");
});

test("a language listed as complete must have every string", () => {
	defineOver<Web, Things, Pages>()({
		fallback: english,
		complete: {
			he: {
				meta: hebrew.meta,
				// @ts-expect-error a complete language lacks `bye`
				web: { greeting: "שלום", kinds: hebrew.web.kinds },
				things: {},
				pages: hebrew.pages,
				emails: hebrew.emails,
			},
		},
		partial: {},
	});
});

test("English cannot be listed a second time", () => {
	expect(() =>
		defineOver<Web, Things, Pages>()({
			fallback: english,
			complete: { en: hebrew },
			partial: {},
		}),
	).toThrow(/en/);
});

/**
 * A tag's label: the row's own in the reader's language, else the name that
 * language's pack gives a tag every library starts with; then the same for
 * the library's language, then for English; then any label the row has.
 */
test("a tag is shown in the reader's language when its row has a label in it", () => {
	const languages = list({ tags: { "genre:poetry": "Xx poetry" } });
	expect(
		languages.tag("genre:poetry", { en: "Poems", xx: "Mine" }, ["xx", "he"]),
	).toBe("Mine");
});

test("a tag every library starts with takes its name from the reader's pack when its row has none", () => {
	const languages = list({ tags: { "genre:poetry": "Xx poetry" } });
	expect(
		languages.tag("genre:poetry", { en: "Poetry", he: "שירה" }, ["xx", "he"]),
	).toBe("Xx poetry");
});

test("a tag with no label in the reader's language is shown in the library's, then in English", () => {
	const languages = list({});
	const labels = { en: "Quiet", he: "שקט" };
	expect(languages.tag("mood:quiet", labels, ["xx", "he"])).toBe("שקט");
	expect(languages.tag("mood:quiet", labels, ["xx", "zz"])).toBe("Quiet");
	// English may be the pack's, for a tag every library starts with.
	expect(languages.tag("genre", {}, ["xx"])).toBe("Genre");
});

test("a tag with a label in one language only is shown in it, whoever reads", () => {
	const languages = list({});
	expect(languages.tag("mood:quiet", { he: "שקט" }, ["xx", "en"])).toBe("שקט");
	expect(languages.tag("mood:quiet", { yy: "Yy" }, ["xx"])).toBe("Yy");
});

test("a tag named like something every object has is still only a tag", () => {
	const languages = list({});
	expect(languages.tag("constructor", { en: "Builder" }, ["he", "xx"])).toBe(
		"Builder",
	);
	expect(languages.tag("toString", {}, ["he"])).toBe("toString");
	expect(languages.tag("genre", { en: 7 as unknown as string }, ["xx"])).toBe(
		"Genre",
	);
});

test("a tag with no label at all is shown by its name, not as nothing", () => {
	const languages = list({});
	expect(languages.tag("mood:quiet", {}, ["xx"])).toBe("mood:quiet");
	expect(languages.tag("mood:quiet", { en: "  " }, [])).toBe("mood:quiet");
});

test("a message is in the language's own words or in English, whole, and says which", () => {
	const languages = list({
		emails: { hello: (name) => ({ subject: `Xx ${name}`, lead: "Xx." }) },
	});
	const hello = languages.email("xx", "hello");
	expect(hello.code).toBe("xx");
	expect(hello.say("Dana")).toEqual({ subject: "Xx Dana", lead: "Xx." });
	// Not translated yet: English, and the email says it is English.
	const bye = languages.email("xx", "bye");
	expect(bye.code).toBe("en");
	expect(bye.say()).toEqual({ subject: "Goodbye", lead: "Come again." });
	expect(languages.email("he", "bye").code).toBe("he");
	expect(languages.email("he", "bye").say().subject).toBe("להתראות");
});

test("a message for a language nobody listed is in English", () => {
	const languages = list({});
	for (const code of ["zz", "", "constructor", "toString"]) {
		const hello = languages.email(code, "hello");
		expect(hello.code).toBe("en");
		expect(hello.say("Dana").subject).toBe("Hello Dana");
	}
});

test("a message of a kind nobody wrote has no words, whatever it is called", () => {
	const languages = list({});
	for (const kind of ["constructor", "toString", "__proto__", "farewell"])
		for (const code of ["en", "he", "xx"])
			expect(languages.email(code, kind as never).say).toBeUndefined();
});

test("an entry left blank is said in English, like one left out", () => {
	const languages = list({
		web: { greeting: "", bye: "Xx", kinds: { new: "", worn: "xx worn" } },
	});
	expect(languages.web("xx", "books")).toEqual({
		greeting: "Hello",
		bye: "Xx",
		kinds: { new: "new", worn: "xx worn" },
	});
});

test("a partial language can say which words are its own", () => {
	const languages = list({
		web: { bye: "Xx", greeting: "", kinds: { worn: "xx worn" } },
		things: { greeting: "Xx, thing" },
		pages: { terms: { title: "Xx terms", body: "Xx." } },
		emails: { bye: () => ({ subject: "Xx", lead: "Xx." }) },
	});
	expect(languages.own("xx")).toEqual({
		web: ["bye", "kinds"],
		things: ["greeting"],
		pages: ["terms"],
		emails: ["bye"],
	});
});

test("a language that says everything has no list of its own words", () => {
	const languages = list({});
	expect(languages.own("en")).toBeNull();
	expect(languages.own("he")).toBeNull();
	expect(languages.own("zz")).toBeNull();
	expect(languages.own("xx")).toEqual({
		web: [],
		things: [],
		pages: [],
		emails: [],
	});
});

test("a code with a region is a language like any other", () => {
	const languages = defineOver<Web, Things, Pages, Emails>()({
		fallback: english,
		complete: { he: hebrew },
		partial: { "pt-br": { meta: made, web: { bye: "Tchau" } } },
	});
	expect(languages.codes).toEqual(["en", "he", "pt-br"]);
	expect(languages.web("pt-br", "books").bye).toBe("Tchau");
	expect(languages.web("pt-br", "books").greeting).toBe("Hello");
	expect(languages.partial("pt-br")).toBe(true);
});
