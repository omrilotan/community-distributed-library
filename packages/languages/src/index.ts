import { define } from "./define.ts";
import * as en from "./en/index.ts";
import * as he from "./he/index.ts";

/**
 * The languages this codebase speaks. English is the fallback and is always
 * whole. A language under `complete` must have every string, and the type
 * check fails when it lacks one; a language under `partial` may lack any, and
 * says those in English.
 *
 * To add a language's words: copy src/en to src/<code>, translate what you
 * can, and list it here under `partial`. A fork lists whichever languages it
 * keeps. Listing a language gives the app its words; which languages a library
 * may offer its members is still the app's own list (contracts and settings),
 * which today knows English and Hebrew.
 */
export const languages = define({
	fallback: en,
	complete: { he },
	partial: {},
});

export type Code = (typeof languages.codes)[number];
export type { Meta } from "./en/meta.ts";
export type { Web } from "./en/web.ts";
export type { Things } from "./en/things.ts";
export type { Facts, Pages, Passage, Step } from "./en/pages.ts";
export type { Language, PartialLanguage } from "./define.ts";
