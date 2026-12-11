import { expect, test } from "vitest";
import { languages } from "@cdl/languages";
import { locales, pages, type Locale } from "./i18n.ts";
import { forThings } from "./legal-things.ts";

/**
 * The long pages, word for word and number for number: the terms and the
 * privacy notice as a library of books and of things reads them, the about
 * page for both, the steps of plugging an assistant in, the error page.
 *
 * The browser tests record these pages too (e2e/words.ts), but with every
 * number turned to 0, so "kept 30 days" could become 90 unseen. Here a
 * retention period, an age or a distance cannot change without the record
 * changing with it.
 *
 * To record a deliberate change: `npm t -w @cdl/web -- pages-record -u`.
 */
const said = { library: "Our Street Library", contact: "library@example.org" };

function record(locale: Locale) {
	const { about, connect, terms, privacy, error } = pages(locale);
	const ofThings = (passages: typeof terms.things, text: string) =>
		forThings(passages, text);
	return {
		about: {
			books: { close: about.books(true), spread: about.books(false) },
			things: { close: about.things(true), spread: about.things(false) },
			open: about.open,
		},
		connect: connect.apps({ command: "COMMAND", editorConfig: "CONFIG" }),
		terms: {
			books: terms.sections(said),
			things: terms
				.sections(said)
				.map(([heading, body]) => [
					ofThings(terms.things, heading),
					ofThings(terms.things, body),
				]),
		},
		privacy: {
			books: privacy.sections(said),
			things: privacy
				.sections(said)
				.map(([heading, paragraphs]) => [
					ofThings(privacy.things, heading),
					paragraphs
						.map((paragraph) => ofThings(privacy.things, paragraph))
						.filter(Boolean),
				]),
		},
		error,
	};
}

/**
 * A language that is only partly translated records the pages it has
 * written itself: the others are English's, whole, and are English's record.
 */
function written(locale: Locale) {
	const all = record(locale);
	const own = languages.own(locale);
	return own
		? Object.fromEntries(
				Object.entries(all).filter(([page]) => own.pages.includes(page)),
			)
		: all;
}

for (const locale of locales) {
	test(`every long page, ${locale}`, async () => {
		const text = JSON.stringify(written(locale), null, "\t") + "\n";
		await expect(text).toMatchFileSnapshot(
			`./__records__/pages.${locale}.json`,
		);
	});
}
