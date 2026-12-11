#!/usr/bin/env node
// Rehearse pending database changes on a copy of each library's database,
// on this computer, before deploying them. Usage:
//
//   node scripts/rehearse-migrations.mjs            # every library in the manifest
//   node scripts/rehearse-migrations.mjs <slug> ... # only these
//
// For each library: ask each database (core, convo) which changes it has. One
// with none waiting is left alone. One with changes waiting is copied into a
// new temporary folder (scripts/db-pull.mjs, with CDL_STATE_DIR), which reads
// its tables and never exports it, so members' pages keep working meanwhile.
// Then: count the rows of every table, apply the pending migrations to the
// copy, count again and run PRAGMA foreign_key_check. Prints ok or DIFF for
// each table and exits non-zero on any difference. It prints counts and table
// names only, never a row, and removes only the folders it made. Production
// is only read.
//
// Needs CLOUDFLARE_API_TOKEN in the environment (for the pull).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** The databases each library has migrations for: their local names and configs. */
export const DATABASES = [
	{
		key: "core",
		name: "cdl-core",
		config: "services/core/wrangler.jsonc",
		migrations: "services/core/migrations",
	},
	{
		key: "convo",
		name: "cdl-convo",
		config: "services/convo/wrangler.jsonc",
		migrations: "services/convo/migrations",
	},
];

const identifier = (name) => `"${String(name).replace(/"/g, '""')}"`;
const literal = (name) => `'${String(name).replace(/'/g, "''")}'`;

/** One query that counts the rows of every table. */
export function countQuery(tables) {
	return tables
		.map(
			(table) =>
				`SELECT ${literal(table)} AS name, COUNT(*) AS n FROM ${identifier(table)}`,
		)
		.join(" UNION ALL ");
}

/**
 * The same count, a few tables to a query: D1 refuses a SELECT joined from
 * more than a handful of others ("too many terms in compound SELECT").
 */
export function countQueries(tables, size = 5) {
	const queries = [];
	for (let from = 0; from < tables.length; from += size)
		queries.push(countQuery(tables.slice(from, from + size)));
	return queries;
}

/** Migration files not yet in d1_migrations, in order. */
export function pending(files, applied) {
	const done = new Set(applied);
	return files
		.filter((file) => file.endsWith(".sql") && !done.has(file))
		.sort();
}

/**
 * Row counts before and after, table by table. A table that lost or gained
 * rows, or went away, is a DIFF; a table the migrations made is new.
 */
export function compare(before, after) {
	const names = [...new Set([...Object.keys(before), ...Object.keys(after)])];
	return names.sort().map((table) => {
		const was = before[table];
		const now = after[table];
		const status = was === undefined ? "new" : was === now ? "ok" : "DIFF";
		return { table, before: was ?? null, after: now ?? null, status };
	});
}

/** Broken foreign keys, as a count per table (never the rows). */
export function brokenKeys(rows) {
	const counts = {};
	for (const row of rows) counts[row.table] = (counts[row.table] ?? 0) + 1;
	return counts;
}

async function main() {
	const { configFor, library, manifest, npx, root } =
		await import("./libraries.mjs");
	const data = manifest();
	const slugs = process.argv.slice(2);
	const libraries = slugs.length
		? slugs.map((slug) => library(data, slug))
		: data.libraries;

	const made = [];
	// Only folders mkdtemp made are removed, and only those.
	const clean = () => {
		for (const dir of made.splice(0))
			rmSync(dir, { recursive: true, force: true });
	};
	process.on("SIGINT", () => {
		clean();
		process.exit(130);
	});

	const local = (database, state) => [
		"d1",
		"execute",
		database.name,
		"--local",
		"--persist-to",
		state,
		"-c",
		database.config,
	];
	const query = (database, state, sql) => {
		const run = spawnSync(
			npx[0],
			[
				...npx.slice(1),
				"wrangler",
				...local(database, state),
				"--json",
				"--command",
				sql,
			],
			{ cwd: root, encoding: "utf8" },
		);
		if (run.status !== 0)
			throw new Error(`a query on the copy of ${database.key} failed`);
		return JSON.parse(run.stdout).flatMap((part) => part.results ?? []);
	};
	const counts = (database, state) => {
		const tables = query(
			database,
			state,
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'",
		).map((row) => row.name);
		if (!tables.length) return {};
		return Object.fromEntries(
			countQueries(tables)
				.flatMap((sql) => query(database, state, sql))
				.map((row) => [row.name, row.n]),
		);
	};

	/** The changes a library's own database has had: one small read of it. */
	const appliedThere = (lib, database) => {
		const run = spawnSync(
			npx[0],
			[
				...npx.slice(1),
				"wrangler",
				"d1",
				"execute",
				`${lib.slug}-${database.key}`,
				"--remote",
				"--json",
				"-c",
				configFor(data, lib.slug, database.key),
				"--command",
				"SELECT name FROM d1_migrations",
			],
			{ cwd: root, encoding: "utf8" },
		);
		if (run.status !== 0)
			throw new Error(
				`could not ask ${lib.slug}'s ${database.key} database which changes it has`,
			);
		return JSON.parse(run.stdout)
			.flatMap((part) => part.results ?? [])
			.map((row) => row.name);
	};

	let failed = false;
	try {
		for (const lib of libraries) {
			console.log(`\n${lib.slug}`);
			// Nothing waiting, nothing copied: most runs read two short lists and stop.
			const due = DATABASES.filter((database) => {
				const waiting = pending(
					readdirSync(join(root, database.migrations)),
					appliedThere(lib, database),
				);
				if (!waiting.length)
					console.log(`  ${database.key}: no changes waiting`);
				return waiting.length > 0;
			});
			if (!due.length) continue;
			const state = mkdtempSync(join(tmpdir(), "cdl-rehearse-"));
			made.push(state);
			const pull = spawnSync(
				process.execPath,
				[
					"scripts/db-pull.mjs",
					...due.map((database) => database.key),
					"--library",
					lib.slug,
				],
				{
					cwd: root,
					env: { ...process.env, CDL_STATE_DIR: state },
					stdio: ["ignore", "ignore", "inherit"],
				},
			);
			if (pull.status !== 0) {
				console.log("  ✗ could not copy its databases");
				failed = true;
				clean();
				continue;
			}
			for (const database of due) {
				const applied = query(
					database,
					state,
					"SELECT name FROM d1_migrations",
				).map((row) => row.name);
				const waiting = pending(
					readdirSync(join(root, database.migrations)),
					applied,
				);
				if (!waiting.length) {
					console.log(`  ${database.key}: no changes waiting`);
					continue;
				}
				console.log(`  ${database.key}: ${waiting.join(", ")}`);
				const before = counts(database, state);
				const apply = spawnSync(
					npx[0],
					[
						...npx.slice(1),
						"wrangler",
						"d1",
						"migrations",
						"apply",
						database.name,
						"--local",
						"--persist-to",
						state,
						"-c",
						database.config,
					],
					{
						cwd: root,
						env: { ...process.env, CI: "true" },
						stdio: ["ignore", "ignore", "inherit"],
					},
				);
				if (apply.status !== 0) {
					console.log(`  ✗ ${database.key}: the changes did not apply`);
					failed = true;
					continue;
				}
				const after = counts(database, state);
				for (const row of compare(before, after)) {
					if (row.status === "DIFF") failed = true;
					console.log(
						`    ${row.status.padEnd(4)} ${row.table}: ${row.before ?? "-"} → ${row.after ?? "-"}`,
					);
				}
				const broken = brokenKeys(
					query(database, state, "PRAGMA foreign_key_check"),
				);
				if (Object.keys(broken).length) {
					failed = true;
					for (const [table, count] of Object.entries(broken))
						console.log(`    DIFF ${table}: ${count} rows with a broken link`);
				} else console.log("    ok   foreign keys");
			}
			clean();
		}
	} finally {
		clean();
	}
	console.log(
		failed
			? "\n✗ Something changed that should not have. Do not deploy; read the lines marked DIFF or ✗."
			: "\n✓ Every library's data came through the changes whole.",
	);
	process.exit(failed ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	main().catch((error) => {
		console.error(`✗ ${error.message}`);
		process.exit(1);
	});
