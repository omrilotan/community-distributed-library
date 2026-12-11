import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const folder = join(import.meta.dirname, "../../services/notify/src");

/**
 * A language is a folder (packages/languages/src/<code>), never a branch: the
 * email Worker takes each message's words, and the direction they read in,
 * from there, and names no language itself.
 */
test("the email Worker names no language, and holds no words of one", () => {
	const naming = readdirSync(folder)
		.filter(
			(name) => /\.ts$/.test(name) && !/(\.test|-samples)\.ts$/.test(name),
		)
		.filter((name) =>
			/["'`]he["'`]|[֐-׿]|\brtl\b/.test(
				readFileSync(join(folder, name), "utf8"),
			),
		);
	assert.deepEqual(naming, []);
});

/**
 * Words belong in the language folders. A table of them written here, one
 * entry per language, is typed for the languages of the day and breaks the
 * type check the day somebody adds another.
 */
test("the contracts hold no table of words per language", () => {
	const contracts = join(import.meta.dirname, "../../packages/contracts/src");
	const tables = readdirSync(contracts)
		.filter((name) => /\.ts$/.test(name) && !/\.test\.ts$/.test(name))
		.filter((name) =>
			/\bhe: (string|["'`])/.test(readFileSync(join(contracts, name), "utf8")),
		);
	assert.deepEqual(tables, []);
});
