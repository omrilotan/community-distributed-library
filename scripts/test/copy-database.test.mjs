import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import { copy, reader, value } from "../copy-database.mjs";

/** A source database, and the reader the copy is given: statements in, rows out. */
function source(sql) {
	const db = new DatabaseSync(":memory:");
	db.exec(sql);
	const asked = [];
	const run = async (statements) => {
		asked.push(statements);
		return statements.map((statement) => db.prepare(statement).all());
	};
	return { db, run, asked };
}

/** A new database made from the copy. */
function made(sql) {
	const db = new DatabaseSync(":memory:");
	db.exec("PRAGMA foreign_keys = ON");
	db.exec(sql);
	return db;
}

const LIBRARY = `
	CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);
	INSERT INTO d1_migrations (name) VALUES ('0001_initial.sql'), ('0002_more.sql');
	CREATE TABLE members (id TEXT PRIMARY KEY, name TEXT NOT NULL, joined INTEGER, note TEXT);
	CREATE TABLE loans (id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id), days REAL);
	CREATE TABLE sessions (id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id), secret TEXT);
	CREATE TABLE invites (id TEXT PRIMARY KEY, token_sealed TEXT, uses INTEGER NOT NULL DEFAULT 0);
	CREATE INDEX loans_by_member ON loans (member_id);
	CREATE TRIGGER members_note AFTER INSERT ON members WHEN NEW.note IS NULL
	BEGIN
		UPDATE members SET note = 'made by the trigger' WHERE id = NEW.id;
	END;
	INSERT INTO members VALUES ('m1', 'It''s "Dana"; --', 5, 'kept'), ('m2', 'שם', NULL, 'kept');
	UPDATE members SET note = NULL WHERE id = 'm2';
	INSERT INTO loans VALUES ('l1', 'm2', 1.5), ('l2', 'm1', NULL);
	INSERT INTO sessions VALUES ('s1', 'm1', 'do not copy');
	INSERT INTO invites VALUES ('i1', 'sealed', 2), ('i2', NULL, 0);
`;

describe("copy-database", () => {
	test("value writes what SQLite reads back as the same thing", () => {
		assert.equal(value(null), "NULL");
		assert.equal(value(undefined), "NULL");
		assert.equal(value(7), "7");
		assert.equal(value(1.5), "1.5");
		assert.equal(value(true), "1");
		assert.equal(value("it's"), "'it''s'");
		assert.equal(value([0, 255, 16]), "X'00ff10'");
	});

	test("the copy has the same tables, rows, index and trigger, and its migration history", async () => {
		const { run } = source(LIBRARY);
		const db = made(await copy({ run }));
		assert.deepEqual(
			db
				.prepare("SELECT id, name, joined, note FROM members ORDER BY id")
				.all()
				.map((row) => ({ ...row })),
			[
				{ id: "m1", name: `It's "Dana"; --`, joined: 5, note: "kept" },
				// The trigger did not run again on the way in: the note is still empty.
				{ id: "m2", name: "שם", joined: null, note: null },
			],
		);
		assert.equal(db.prepare("SELECT count(*) AS n FROM loans").get().n, 2);
		assert.deepEqual(
			db
				.prepare("SELECT name FROM d1_migrations ORDER BY id")
				.all()
				.map((row) => row.name),
			["0001_initial.sql", "0002_more.sql"],
		);
		assert.deepEqual(
			db
				.prepare(
					"SELECT type, name FROM sqlite_master WHERE type IN ('index', 'trigger') AND name NOT LIKE 'sqlite_%' ORDER BY name",
				)
				.all()
				.map((row) => `${row.type} ${row.name}`),
			["index loans_by_member", "trigger members_note"],
		);
		assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
	});

	test("a table of credentials comes over empty, and a sealed value is never read", async () => {
		const { run, asked } = source(LIBRARY);
		const db = made(
			await copy({
				run,
				empty: ["sessions"],
				blank: { invites: { token_sealed: "NULL" } },
			}),
		);
		assert.equal(db.prepare("SELECT count(*) AS n FROM sessions").get().n, 0);
		assert.deepEqual(
			db
				.prepare("SELECT id, token_sealed, uses FROM invites ORDER BY id")
				.all()
				.map((row) => ({ ...row })),
			[
				{ id: "i1", token_sealed: null, uses: 2 },
				{ id: "i2", token_sealed: null, uses: 0 },
			],
		);
		const read = asked.flat().join("\n");
		assert.doesNotMatch(read, /FROM "sessions"/);
		assert.doesNotMatch(read, /SELECT \* FROM "invites"/);
	});

	test("a table longer than one read is read to its end", async () => {
		const {
			db: from,
			run,
			asked,
		} = source(
			"CREATE TABLE numbers (n INTEGER PRIMARY KEY); CREATE TABLE few (n INTEGER);",
		);
		const insert = from.prepare("INSERT INTO numbers VALUES (?)");
		for (let n = 1; n <= 25; n++) insert.run(n);
		from.exec("INSERT INTO few VALUES (1)");
		const db = made(await copy({ run, page: 10 }));
		assert.equal(db.prepare("SELECT count(*) AS n FROM numbers").get().n, 25);
		assert.equal(db.prepare("SELECT sum(n) AS n FROM numbers").get().n, 325);
		// The short table is not asked for again.
		assert.equal(
			asked.flat().filter((statement) => /FROM "few"/.test(statement)).length,
			1,
		);
	});

	test("nothing in the copy can be read as an instruction to export or drop", async () => {
		const { run } = source(LIBRARY);
		const sql = await copy({ run });
		assert.match(sql, /^PRAGMA defer_foreign_keys = true;/);
		assert.doesNotMatch(sql, /DROP |ATTACH /);
	});

	test("reader asks every question in one command, and matches each answer to its question", async () => {
		const commands = [];
		const run = reader((command) => {
			commands.push(command);
			return JSON.stringify([
				{ results: [{ n: 1 }], success: true },
				{ success: true },
			]);
		});
		assert.deepEqual(
			await run(["SELECT 1\n\t\tAS n", "SELECT 2 AS n WHERE 0"]),
			[[{ n: 1 }], []],
		);
		assert.deepEqual(commands, ["SELECT 1 AS n; SELECT 2 AS n WHERE 0"]);
	});

	test("reader stops when the answers do not match the questions", async () => {
		const run = reader(() => JSON.stringify([{ results: [] }]));
		await assert.rejects(run(["SELECT 1", "SELECT 2"]), /answer/);
	});
});
