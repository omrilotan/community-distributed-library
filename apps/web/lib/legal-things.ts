import type { Passage } from "@cdl/languages";

/**
 * The terms and the privacy notice for a library of things: the same text,
 * with each passage that speaks of books said of things instead. The pairs of
 * exact passages are written beside each page, in its language's folder
 * (pages.ts), so nothing else in the legal text moves; a passage that has no
 * place in a library of things (ISBN lookups) becomes empty and is left out.
 */

/** A legal passage as a library of things says it; empty when it does not apply. */
export function forThings(passages: readonly Passage[], text: string): string {
	let said = text;
	for (const [books, things] of passages) {
		if (said.includes(books)) said = said.split(books).join(things);
	}
	return said;
}
