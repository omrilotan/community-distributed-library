import { expect, test } from "vitest";
import { codes, FALLBACK, isCode, settle, speak } from "./codes.ts";
import { languages } from "./index.ts";

/** A code base that also builds a made-up language, to show the list can grow. */
const built = ["en", "he", "xx"];

test("the codes are the languages listed, in the same order", () => {
	expect([...languages.codes]).toEqual([...codes]);
	expect(codes[0]).toBe(FALLBACK);
});

test("a code is one this code base builds", () => {
	expect(isCode("he")).toBe(true);
	expect(isCode("xx")).toBe(false);
	expect(isCode("xx", built)).toBe(true);
	expect(isCode(undefined)).toBe(false);
	expect(isCode("constructor")).toBe(false);
});

test("a library offers what it chose, in the order the languages are built", () => {
	expect(settle(["xx", "en"], "xx", built)).toEqual({
		languages: ["en", "xx"],
		defaultLocale: "xx",
	});
});

test("a language no longer built is not offered, and nothing fails", () => {
	expect(settle(["en", "xx"], "xx")).toEqual({
		languages: ["en"],
		defaultLocale: "en",
	});
});

test("a library left with no language offers English", () => {
	expect(settle(["xx"], "xx")).toEqual({
		languages: ["en"],
		defaultLocale: "en",
	});
	expect(settle([], null)).toEqual({ languages: ["en"], defaultLocale: "en" });
	expect(settle([""], "")).toEqual({ languages: ["en"], defaultLocale: "en" });
});

test("a default the library does not offer gives way to the first it does", () => {
	expect(settle(["he", "xx"], "en", built)).toEqual({
		languages: ["he", "xx"],
		defaultLocale: "he",
	});
});

test("a language is offered once, however often it was stored", () => {
	expect(settle(["he", "he", "en"], "he").languages).toEqual(["en", "he"]);
});

test("someone whose language is gone is spoken to in the library's own", () => {
	expect(speak("he", ["en"], "en")).toBe("en");
	expect(speak("xx", ["en", "he"], "he")).toBe("he");
	expect(speak(null, ["en", "he"], "he")).toBe("he");
	expect(speak("he", ["en", "he"], "en")).toBe("he");
});

test("every language says which script it is written in, and whether it is whole", () => {
	for (const code of codes) {
		expect(["latin", "hebrew", "other"]).toContain(languages.meta(code).script);
		expect(typeof languages.partial(code)).toBe("boolean");
	}
	// English is whole by definition.
	expect(languages.partial("en")).toBe(false);
	expect(languages.meta("he").script).toBe("hebrew");
	expect(languages.partial("zz")).toBe(false);
});
