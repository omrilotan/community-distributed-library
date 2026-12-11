import { FALLBACK, isCode } from "@cdl/languages/codes";

/** A tag's or a tag group's row, as far as its labels go. */
export interface Labelled {
	labels: string | null;
	label_en: string;
	label_he: string;
}

/** Every label the row's JSON holds, whatever language it is keyed by. */
function written(row: Labelled): Record<string, string> {
	let stored: unknown = null;
	try {
		stored = row.labels ? JSON.parse(row.labels) : null;
	} catch {
		stored = null;
	}
	const labels: Record<string, string> = {};
	if (stored && typeof stored === "object" && !Array.isArray(stored))
		for (const [code, label] of Object.entries(stored))
			if (typeof label === "string" && label.trim()) labels[code] = label;
	return labels;
}

/**
 * The labels an edit is laid over: everything written, a language this build
 * does not have included, so that an edit made while a language is away does
 * not throw its labels out. A row nothing can be read from (broken) gives its
 * two old columns.
 */
export function keptLabels(row: Labelled): Record<string, string> {
	const labels = written(row);
	return Object.keys(labels).length
		? labels
		: { en: row.label_en, he: row.label_he };
}

/**
 * The labels the API answers with, keyed by language: what is written in a
 * language built here, over the two old columns. The web release before this
 * one reads an English and a Hebrew label off every tag, so while the old
 * columns exist the answer has both: the tag's own, or the copy the column
 * holds (its English, else any). A tag is never without a label.
 */
export function storedLabels(row: Labelled): Record<string, string> {
	const labels: Record<string, string> = {
		en: row.label_en,
		he: row.label_he,
	};
	for (const [code, label] of Object.entries(written(row)))
		if (isCode(code)) labels[code] = label;
	return labels;
}

/**
 * Labels as they are written: the JSON, and the two old columns, which may
 * not be empty while they exist. Each takes its own language's label, else
 * English, else any.
 */
export function writtenLabels(labels: Record<string, string>): {
	labels: string;
	en: string;
	he: string;
} {
	const any = labels[FALLBACK] ?? Object.values(labels)[0] ?? "";
	return {
		labels: JSON.stringify(labels),
		en: labels.en ?? any,
		he: labels.he ?? any,
	};
}
