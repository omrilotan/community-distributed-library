// A copy of a database made by reading it: its tables, its rows, then its
// indexes and triggers, as SQL to run into an empty database.
//
// Why not `wrangler d1 export`: an export stops every other query on the
// database until it is done ("Currently processing a long-running export"),
// so a member who opens a page in those seconds gets an error. Reading the
// tables is ordinary queries, and nobody waits.
//
// The copy is not one moment in time: a row written while it runs may be in
// one table and not yet in another. That is enough for a rehearsal or a
// developer's own copy, and not a backup (services/core/src/backup.ts is).

const identifier = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** Rows of these never leave production, and these values are never read. */
export const CREDENTIALS = {
	core: {
		empty: [
			"sessions",
			"magic_links",
			"consent_codes",
			"access_tokens",
			"webhook_deliveries",
			"push_subscriptions",
			"pending_emails",
		],
		blank: {
			invites: { token_sealed: "NULL" },
			webhooks: { secret: "''" },
		},
	},
};

/** A value as SQLite reads it back: bytes (a list of numbers) as a blob. */
export function value(given) {
	if (given === null || given === undefined) return "NULL";
	if (typeof given === "number")
		return Number.isFinite(given) ? String(given) : "NULL";
	if (typeof given === "bigint") return String(given);
	if (typeof given === "boolean") return given ? "1" : "0";
	if (Array.isArray(given) || given instanceof Uint8Array)
		return `X'${[...given].map((byte) => Number(byte).toString(16).padStart(2, "0")).join("")}'`;
	return `'${String(given).replace(/'/g, "''")}'`;
}

const ROW = "__copy_rowid";

/**
 * The SQL that makes the copy. `run` takes a list of statements and answers
 * with each one's rows, in order (one call, one round trip). `empty` names
 * tables whose rows are left behind; `blank` gives, per table and column, the
 * SQL to put in place of a value that must not be read. A table is read
 * `page` rows at a time, onward from the last row read.
 */
export async function copy({ run, empty = [], blank = {}, page = 500 }) {
	const [objects] = await run([
		`SELECT type, name, sql FROM sqlite_master
		  WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'
		  ORDER BY rowid`,
	]);
	const tables = objects.filter((object) => object.type === "table");
	const read = tables
		.map((table) => table.name)
		.filter((name) => !empty.includes(name));

	// A table with a value not to be read is asked for column by column.
	const guarded = read.filter((name) => blank[name]);
	const described = guarded.length
		? await run(guarded.map((name) => `PRAGMA table_info(${identifier(name)})`))
		: [];
	const columns = Object.fromEntries(
		guarded.map((name, index) => [
			name,
			described[index].map((column) =>
				column.name in blank[name]
					? `${blank[name][column.name]} AS ${identifier(column.name)}`
					: identifier(column.name),
			),
		]),
	);
	const select = (name, after) =>
		`SELECT rowid AS ${ROW}, ${columns[name]?.join(", ") ?? "*"} FROM ${identifier(name)}
		  WHERE rowid > ${after} ORDER BY rowid LIMIT ${page}`;

	const rows = Object.fromEntries(read.map((name) => [name, []]));
	let more = read.map((name) => ({ name, after: 0 }));
	while (more.length) {
		const answers = await run(
			more.map(({ name, after }) => select(name, after)),
		);
		more = more.flatMap(({ name }, index) => {
			const got = answers[index] ?? [];
			rows[name].push(...got);
			return got.length === page
				? [{ name, after: got[got.length - 1][ROW] }]
				: [];
		});
	}

	const lines = ["PRAGMA defer_foreign_keys = true;"];
	for (const table of tables) lines.push(`${table.sql};`);
	for (const name of read)
		for (const row of rows[name]) {
			const names = Object.keys(row).filter((column) => column !== ROW);
			lines.push(
				`INSERT INTO ${identifier(name)} (${names.map(identifier).join(", ")}) VALUES (${names
					.map((column) => value(row[column]))
					.join(", ")});`,
			);
		}
	// After the rows: an index is built once, and a trigger does not run again
	// on rows it already ran on.
	for (const kind of ["index", "view", "trigger"])
		for (const object of objects)
			if (object.type === kind) lines.push(`${object.sql};`);
	return lines.join("\n") + "\n";
}

/**
 * A `run` for `copy` over a command line: `execute` is given every statement
 * of a round as one command and answers what `wrangler d1 execute --json`
 * prints, a list with one entry per statement.
 */
export function reader(execute) {
	return async (statements) => {
		const answers = JSON.parse(
			execute(
				statements
					.map((statement) => statement.replace(/\s+/g, " ").trim())
					.join("; "),
			),
		);
		if (!Array.isArray(answers) || answers.length !== statements.length)
			throw new Error(
				"the database did not answer each question it was asked: no copy was made",
			);
		return answers.map((answer) => answer.results ?? []);
	};
}
