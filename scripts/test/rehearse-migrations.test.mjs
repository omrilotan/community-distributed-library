import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import {
	brokenKeys,
	compare,
	countQueries,
	countQuery,
	pending,
} from "../rehearse-migrations.mjs";

describe("rehearse-migrations", () => {
	test("compare marks lost, gained and dropped rows as DIFF", () => {
		const rows = compare(
			{ loans: 5, copies: 3, members: 2, gone: 1 },
			{ loans: 5, copies: 4, members: 1, gifts: 0 },
		);
		assert.deepEqual(rows, [
			{ table: "copies", before: 3, after: 4, status: "DIFF" },
			{ table: "gifts", before: null, after: 0, status: "new" },
			{ table: "gone", before: 1, after: null, status: "DIFF" },
			{ table: "loans", before: 5, after: 5, status: "ok" },
			{ table: "members", before: 2, after: 1, status: "DIFF" },
		]);
	});

	test("pending lists the SQL files not yet applied, in order", () => {
		assert.deepEqual(
			pending(
				["0002_b.sql", "0001_a.sql", "0003_c.sql", "README.md"],
				["0001_a.sql"],
			),
			["0002_b.sql", "0003_c.sql"],
		);
		assert.deepEqual(pending(["0001_a.sql"], ["0001_a.sql"]), []);
	});

	test("countQuery counts every table, whatever its name", () => {
		const db = new DatabaseSync(":memory:");
		db.exec(`CREATE TABLE loans (id INTEGER); INSERT INTO loans VALUES (1), (2);
			CREATE TABLE "odd ""name'" (id INTEGER); INSERT INTO "odd ""name'" VALUES (1);
			CREATE TABLE empty (id INTEGER);`);
		const rows = db.prepare(countQuery(["loans", `odd "name'`, "empty"])).all();
		assert.deepEqual(Object.fromEntries(rows.map((row) => [row.name, row.n])), {
			loans: 2,
			[`odd "name'`]: 1,
			empty: 0,
		});
	});

	test("countQueries asks about every table, a few at a time", () => {
		// D1 refuses a SELECT joined from more than a handful of others
		// ("too many terms in compound SELECT"), and a library has dozens of tables.
		const db = new DatabaseSync(":memory:");
		const tables = Array.from({ length: 23 }, (_, index) => `t${index}`);
		for (const table of tables)
			db.exec(
				`CREATE TABLE ${table} (id INTEGER); INSERT INTO ${table} VALUES (1)`,
			);
		const queries = countQueries(tables);
		for (const query of queries)
			assert.ok(query.split(" UNION ALL ").length <= 5, "five tables at most");
		const rows = queries.flatMap((query) => db.prepare(query).all());
		assert.deepEqual(rows.map((row) => row.name).sort(), [...tables].sort());
		assert.ok(rows.every((row) => row.n === 1));
		assert.deepEqual(countQueries([]), []);
	});

	test("brokenKeys counts broken links per table and holds no row", () => {
		const db = new DatabaseSync(":memory:");
		db.exec(`PRAGMA foreign_keys = OFF; CREATE TABLE members (id INTEGER PRIMARY KEY);
			CREATE TABLE loans (id INTEGER, member_id INTEGER REFERENCES members(id));
			INSERT INTO members VALUES (1);
			INSERT INTO loans VALUES (1, 1), (2, 7), (3, 8);`);
		const counts = brokenKeys(db.prepare("PRAGMA foreign_key_check").all());
		assert.deepEqual(counts, { loans: 2 });
	});
});
