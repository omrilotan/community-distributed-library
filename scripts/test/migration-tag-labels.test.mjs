import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";

const migration = readFileSync(
	new URL(
		"../../services/core/migrations/0018_tag_labels.sql",
		import.meta.url,
	),
	"utf8",
);

/** The tables as the release before left them, with what the migration reads. */
function before(offered) {
	const db = new DatabaseSync(":memory:");
	db.exec(`
		CREATE TABLE communities (id TEXT PRIMARY KEY, languages_offered TEXT NOT NULL DEFAULT 'en');
		CREATE TABLE tag_namespaces (id TEXT PRIMARY KEY, label_en TEXT NOT NULL, label_he TEXT NOT NULL, builtin INTEGER NOT NULL DEFAULT 0);
		CREATE TABLE tags (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, label_en TEXT NOT NULL, label_he TEXT NOT NULL, builtin INTEGER NOT NULL DEFAULT 0);
		INSERT INTO tag_namespaces VALUES ('genre', 'Genre', 'ז׳אנר', 1), ('mood', 'מצב רוח', 'מצב רוח', 0), ('same', 'Radio', 'Radio', 1);
		INSERT INTO tags VALUES ('1', 'genre:poetry', 'Poetry', 'שירה', 1), ('2', 'mood:tense', 'מתח', 'מתח', 0), ('3', 'mood:calm', 'Calm', 'רגוע', 0), ('4', 'genre:jazz', 'Jazz', 'Jazz', 1);
	`);
	if (offered)
		db.prepare("INSERT INTO communities VALUES ('c', ?)").run(offered);
	db.exec(migration);
	const labels = (table, key, id) =>
		JSON.parse(
			db.prepare(`SELECT labels FROM ${table} WHERE ${key} = ?`).get(id).labels,
		);
	return {
		db,
		tag: (slug) => labels("tags", "slug", slug),
		group: (id) => labels("tag_namespaces", "id", id),
	};
}

describe("migration 0018, tag labels", () => {
	test("a library of two languages keeps both labels of every tag", () => {
		const { tag, group } = before("en,he");
		assert.deepEqual(tag("genre:poetry"), { en: "Poetry", he: "שירה" });
		assert.deepEqual(tag("mood:calm"), { en: "Calm", he: "רגוע" });
		// The same word twice may be meant: it is left as it is.
		assert.deepEqual(tag("mood:tense"), { en: "מתח", he: "מתח" });
		assert.deepEqual(group("mood"), { en: "מצב רוח", he: "מצב רוח" });
	});

	test("a library of one language keeps one label where the other was only a copy", () => {
		const { tag, group } = before("he");
		// The release before filled the language nobody wrote with a copy: a
		// rename would leave that copy behind, so it is not made a label.
		assert.deepEqual(tag("mood:tense"), { he: "מתח" });
		assert.deepEqual(group("mood"), { he: "מצב רוח" });
		// Two different labels were both written, and a tag every library
		// starts with is the same everywhere.
		assert.deepEqual(tag("mood:calm"), { en: "Calm", he: "רגוע" });
		assert.deepEqual(tag("genre:jazz"), { en: "Jazz", he: "Jazz" });
		assert.deepEqual(group("same"), { en: "Radio", he: "Radio" });
		assert.deepEqual(before("en").tag("mood:tense"), { en: "מתח" });
	});

	test("a database with no library yet keeps both labels", () => {
		assert.deepEqual(before(null).tag("mood:tense"), { en: "מתח", he: "מתח" });
	});

	test("a rename by the release before reaches the labels of a one-language tag", () => {
		const { db, tag } = before("he");
		db.exec(
			"UPDATE tags SET label_en = 'מותחן', label_he = 'מותחן' WHERE slug = 'mood:tense'",
		);
		assert.deepEqual(tag("mood:tense"), { en: "מותחן", he: "מותחן" });
	});
});
