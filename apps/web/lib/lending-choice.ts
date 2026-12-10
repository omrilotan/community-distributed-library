/**
 * The edit form asks one lending question; core keeps two fields. Giving
 * away is lending where the borrower keeps it, so "gift" is lendable plus
 * the flag, and pausing or reference leave the flag as it is: a paused gift
 * resumes as a gift.
 */
export type Lending = "lendable" | "paused" | "reference";
export type LendingChoice = Lending | "gift";

const CHOICES: readonly string[] = ["lendable", "gift", "paused", "reference"];

const isChoice = (value: unknown): value is LendingChoice =>
	typeof value === "string" && CHOICES.includes(value);

const lendingOf = (choice: LendingChoice): Lending =>
	choice === "gift" ? "lendable" : choice;

/** The answer the form shows checked for a copy. */
export function currentChoice(copy: {
	lending: Lending;
	giveAway: boolean;
}): LendingChoice {
	return copy.lending === "lendable" && copy.giveAway ? "gift" : copy.lending;
}

/** What to send core for the picked answer, given the one the form showed. */
export function lendingFields(
	choice: FormDataEntryValue | null,
	was: FormDataEntryValue | null,
): { lending?: Lending; giveAway?: boolean } {
	// Nothing picked: the choices were disabled (a copy out on loan).
	if (!isChoice(choice)) return {};
	const lending = lendingOf(choice);
	return {
		// Only when it changed: an unchanged "paused" on a given item reads to
		// core as keeping it, which it refuses while someone waits.
		...(isChoice(was) && lendingOf(was) === lending ? {} : { lending }),
		// Said outright for the two lent answers: a paused gift shows as
		// "paused", so what it was cannot tell whether the flag is set.
		...(choice === "gift" ? { giveAway: true } : {}),
		...(choice === "lendable" ? { giveAway: false } : {}),
	};
}
