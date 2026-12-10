"use client";

import { useEffect } from "react";

/**
 * A folded row shows its value while closed. The page draws the saved one;
 * this keeps it current while the person changes what is inside, so a
 * closed fold never looks as if a change was lost. Without a script the
 * saved value shows, and the next page has the new one.
 */
export function FoldValues() {
	useEffect(() => {
		const onChange = (event: Event) => {
			const field = event.target;
			if (!(field instanceof HTMLInputElement)) return;
			const fold = field.closest("details.fold-row");
			const shown = fold?.querySelector<HTMLElement>(
				":scope > summary .fold-value",
			);
			if (!fold || !shown || shown.dataset.live === undefined) return;
			shown.textContent = describe(fold, shown);
		};
		document.addEventListener("input", onChange);
		document.addEventListener("change", onChange);
		return () => {
			document.removeEventListener("input", onChange);
			document.removeEventListener("change", onChange);
		};
	}, []);
	return null;
}

/** What a fold holds, said the way the page says it. */
function describe(fold: Element, shown: HTMLElement): string {
	const none = shown.dataset.none ?? "";
	// Chips: the chosen ones, two by name and the rest as a count.
	const chips = [
		...fold.querySelectorAll<HTMLInputElement>(".chip-check input"),
	];
	if (chips.length) {
		const names = chips
			.filter((chip) => chip.checked)
			.map((chip) => chip.closest("label")?.textContent?.trim() ?? "");
		if (!names.length) return none;
		return (
			names.slice(0, 2).join(", ") +
			(names.length > 2 ? ` +${names.length - 2}` : "")
		);
	}
	const values = [
		...fold.querySelectorAll<HTMLInputElement>(
			"input[type=text], input[type=number], input[type=url]",
		),
	]
		.map((input) => input.value.trim())
		.filter(Boolean);
	if (!values.length) return none;
	// A number of days says "days", in the page's own words.
	const { one, many } = shown.dataset;
	if (many && values.length === 1 && /^\d+$/.test(values[0]!))
		return values[0] === "1" && one ? one : many.replace("{n}", values[0]!);
	return values.slice(0, 2).join(" · ");
}
