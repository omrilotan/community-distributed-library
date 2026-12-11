/**
 * How much of each language is translated, and what is missing: what
 * `npm run languages` prints. English is the reference; a string a language
 * lacks is said in English, so nothing breaks, and this is the list of what
 * is left to translate.
 */

/** The files of a language's folder that hold words, in reading order. */
const FILES = ["web", "things", "pages", "tags", "emails"] as const;

type Folder = Partial<Record<(typeof FILES)[number] | "meta", unknown>>;

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Every string a file holds, by its path: a string, a list or a function is
 * one; an object is the strings inside it.
 */
export function leaves(value: unknown, path = ""): string[] {
	if (!isObject(value)) return path ? [path] : [];
	return Object.entries(value).flatMap(([key, inner]) =>
		leaves(inner, path ? `${path}.${key}` : key),
	);
}

/** What is at a path, or undefined. */
function at(value: unknown, path: string): unknown {
	let found = value;
	for (const key of path.split(".")) {
		if (!isObject(found) || !Object.hasOwn(found, key)) return undefined;
		found = found[key];
	}
	return found;
}

/** A language against the reference: how many strings, and which it lacks. */
export function coverage(
	reference: Folder,
	own: Folder,
): { total: number; translated: number; missing: Record<string, string[]> } {
	let total = 0;
	let translated = 0;
	const missing: Record<string, string[]> = {};
	for (const file of FILES) {
		const lacking = leaves(reference[file]).filter((path) => {
			total++;
			const said = at(own[file], path);
			// An empty string is a string nobody wrote.
			if (said === undefined || said === null || said === "") return true;
			translated++;
			return false;
		});
		if (lacking.length) missing[`${file}.ts`] = lacking;
	}
	return { total, translated, missing };
}

/** The lines to print: every language built here, the reference first. */
export function report(packs: {
	fallback: Folder;
	complete: Record<string, Folder>;
	partial: Record<string, Folder>;
}): string[] {
	const name = (folder: Folder) =>
		isObject(folder.meta) ? String(folder.meta.name) : "";
	const whole = coverage(packs.fallback, packs.fallback);
	const lines = [
		`en  ${name(packs.fallback)}  the reference: ${whole.total} strings`,
	];
	for (const kind of ["complete", "partial"] as const)
		for (const [code, folder] of Object.entries(packs[kind])) {
			const { total, translated, missing } = coverage(packs.fallback, folder);
			lines.push(
				`${code}  ${name(folder)}  ${kind}: ${translated} of ${total} (${Math.floor((translated / total) * 100)}%)`,
			);
			for (const [file, paths] of Object.entries(missing))
				lines.push(`    ${file}, ${paths.length} missing: ${paths.join(", ")}`);
		}
	return lines;
}
