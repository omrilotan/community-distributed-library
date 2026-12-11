import { define } from "./define.ts";
import * as en from "./en/index.ts";
import * as he from "./he/index.ts";

/**
 * The languages this codebase speaks. English is the fallback and is always
 * whole. A language under `complete` must have every string, and the type
 * check fails when it lacks one; a language under `partial` may lack any, and
 * says those in English.
 *
 * To add a language: CONTRIBUTING.md, "Add a language". In short, a folder
 * src/<code> with what is translated so far, listed here under `partial`,
 * and its code in codes.ts; `npm run languages` says what is left. A fork
 * lists whichever languages it keeps, and gives codes.ts the same codes: contracts, core and the scripts
 * read that file to know a language without carrying its words. A library's
 * admin then ticks which of the built languages their library offers.
 */
export const packs = {
	fallback: en,
	complete: { he },
	partial: {},
};

export const languages = define(packs);

export type Code = (typeof languages.codes)[number];
export type { Meta } from "./en/meta.ts";
export type { Web } from "./en/web.ts";
export type { Things } from "./en/things.ts";
export type { Tags } from "./en/tags.ts";
export type { Emails, Words } from "./en/emails.ts";
export type { Facts, Pages, Passage, Step } from "./en/pages.ts";
export type { Language, PartialLanguage } from "./define.ts";
