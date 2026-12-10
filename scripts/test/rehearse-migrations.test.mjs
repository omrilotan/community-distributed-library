import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import {
	brokenKeys,
	compare,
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
