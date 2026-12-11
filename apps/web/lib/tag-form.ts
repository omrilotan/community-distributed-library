import { locales } from "./i18n.ts";

/** The name of the field a label in one language is written in. */
export const labelField = (kind: "label" | "namespaceLabel", code: string) =>
	`${kind}-${code}`;

/**
 * The labels a moderator wrote, keyed by language. Only the languages the
 * library offers are on the form; an empty field is left out, so that
 * language keeps the label it had.
 */
export function labelsFrom(
	form: FormData,
	kind: "label" | "namespaceLabel",
): Record<string, string> {
	const labels: Record<string, string> = {};
	for (const code of locales) {
		const text = String(form.get(labelField(kind, code)) ?? "").trim();
		if (text) labels[code] = text;
	}
	return labels;
}
