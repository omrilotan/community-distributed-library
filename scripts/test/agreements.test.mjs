import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { SERVICES, SHARED_SERVICES, root } from "../libraries.mjs";

/**
 * What two parts of the project must agree on with no import between them:
 * a list in a document and the code it describes, a name written in two
 * Workers. Each test here is the only thing holding one such pair together.
 * docs/architecture.md ("Links nothing checks") lists the pairs that have no
 * test at all.
 */
const read = (...path) => readFileSync(join(root, ...path), "utf8");
const folders = (...path) =>
	readdirSync(join(root, ...path), { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name);

describe("every Worker in the code", () => {
	test("is one the deploy knows", () => {
		const known = [...SERVICES, ...SHARED_SERVICES].map((one) => one.dir);
		const found = ["services", "apps"].flatMap((group) =>
			folders(group)
				.filter((name) => existsSync(join(root, group, name, "wrangler.jsonc")))
				.map((name) => `${group}/${name}`),
		);
		assert.deepEqual(found.sort(), known.sort());
	});
});

describe("core's schedule", () => {
	test("in its config is the one its code acts on", () => {
		const configured = [
			...read("services/core/wrangler.jsonc")
				.match(/"crons":\s*\[([^\]]+)\]/)[1]
				.matchAll(/"([^"]+)"/g),
		].map((match) => match[1]);
		const acted = [
			...read("services/core/src/index.ts").matchAll(
				/event\.cron [!=]== "([^"]+)"/g,
			),
		].map((match) => match[1]);
		assert.deepEqual([...new Set(acted)].sort(), configured.sort());
	});
});

describe("the tables that record scheduled jobs", () => {
	test("are the same in every Worker that keeps them", () => {
		// One piece of code writes them all: runJob in packages/contracts.
		const [core, ...others] = [
			"services/core/migrations/0013_job_runs.sql",
			"services/convo/migrations/0002_job_runs.sql",
			"services/ops/migrations/0002_job_runs.sql",
		].map((file) => read(file));
		for (const other of others) assert.equal(other, core);
	});
});

describe("a webhook's headers", () => {
	const sent = [
		...read("services/core/src/events.ts").matchAll(/"(x-cdl-[a-z-]+)":/g),
	].map((match) => match[1]);

	test("are found in core", () => assert.ok(sent.length >= 3));

	for (const page of [
		"apps/web/app/connect/page.tsx",
		"apps/landing/site/developers.html",
	])
		test(`are each described in ${page}`, () => {
			const text = read(page);
			assert.deepEqual(
				sent.filter((header) => !text.includes(header)),
				[],
			);
		});
});

describe("the checks", () => {
	const names = [
		...read("packages/contracts/src/checks.ts").matchAll(
			/^\t([a-z_]+): "docs\/runbooks\//gm,
		),
	].map((match) => match[1]);

	test("are found in contracts", () => assert.ok(names.length >= 17));

	test("are each in the record of expectations", () => {
		const record = read("docs/expectations.md");
		assert.deepEqual(
			names.filter((name) => !record.includes(`| \`${name}\``)),
			[],
		);
	});
});

describe("the operator skills", () => {
	for (const file of [".claude/README.md", "AGENTS.md"])
		test(`each have a row in the table of ${file}`, () => {
			const rows = read(file)
				.split("\n")
				.filter((line) => line.startsWith("|"));
			assert.deepEqual(
				folders(".claude", "skills").filter(
					(skill) => !rows.some((row) => row.includes(`\`${skill}\``)),
				),
				[],
			);
		});
});
