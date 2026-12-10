import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, beforeEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { LIST, isProtected, update } from "../update-code.mjs";

const made = [];
after(() => {
	for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function folder(files) {
	const dir = mkdtempSync(join(tmpdir(), "cdl-update-test-"));
	made.push(dir);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), text);
	}
	return dir;
}
const read = (dir, path) => readFileSync(join(dir, path), "utf8");
const marks = {
	"scripts/libraries.mjs": "// libraries",
	"libraries.example.json": "{}",
	"package.json": "{}",
};

describe("update-code", () => {
	let root;
	let from;
	beforeEach(() => {
		root = folder({
			...marks,
			"README.md": "old readme",
			"same.txt": "same",
			"libraries.json": "my libraries",
			".keys/our-street.vapid.json": "my key",
			".env": "CLOUDFLARE_API_TOKEN=mine",
			"node_modules/thing/index.js": "installed",
			"mine.txt": "something I made",
		});
		from = folder({
			...marks,
			"README.md": "new readme",
			"same.txt": "same",
			"services/core/new.ts": "new file",
			"libraries.json": "theirs",
			".keys/our-street.vapid.json": "theirs",
			".env": "theirs",
			".env.local": "theirs",
			"node_modules/thing/index.js": "theirs",
		});
	});

	test("a dry run says what would change and changes nothing", () => {
		const plan = update({ root, from, dryRun: true });
		assert.deepEqual(plan.added, ["services/core/new.ts"]);
		assert.deepEqual(plan.changed, ["README.md"]);
		assert.deepEqual(plan.removed, []);
		assert.equal(read(root, "README.md"), "old readme");
		assert.equal(existsSync(join(root, "services/core/new.ts")), false);
		assert.equal(existsSync(join(root, LIST)), false);
	});

	test("copies new and changed files and keeps the operator's own", () => {
		update({ root, from, dryRun: false });
		assert.equal(read(root, "README.md"), "new readme");
		assert.equal(read(root, "services/core/new.ts"), "new file");
		assert.equal(read(root, "libraries.json"), "my libraries");
		assert.equal(read(root, ".keys/our-street.vapid.json"), "my key");
		assert.equal(read(root, ".env"), "CLOUDFLARE_API_TOKEN=mine");
		assert.equal(existsSync(join(root, ".env.local")), false);
		assert.equal(read(root, "node_modules/thing/index.js"), "installed");
		assert.equal(read(root, "mine.txt"), "something I made");
	});

	test("removes only files an earlier update put here", () => {
		update({ root, from, dryRun: false });
		rmSync(join(from, "services/core/new.ts"));
		const plan = update({ root, from, dryRun: false });
		assert.deepEqual(plan.removed, ["services/core/new.ts"]);
		assert.equal(existsSync(join(root, "services/core/new.ts")), false);
		assert.equal(read(root, "mine.txt"), "something I made");
	});

	test("never removes a protected or outside path, even if listed", () => {
		writeFileSync(
			join(root, LIST),
			[
				"libraries.json",
				".env",
				".keys/our-street.vapid.json",
				"../outside",
				"mine.txt",
			].join("\n"),
		);
		const outside = join(dirname(root), "outside");
		const plan = update({ root, from, dryRun: false });
		assert.deepEqual(plan.removed, ["mine.txt"]);
		assert.equal(read(root, "libraries.json"), "my libraries");
		assert.equal(read(root, ".env"), "CLOUDFLARE_API_TOKEN=mine");
		assert.equal(existsSync(outside), false);
	});

	test("refuses a folder that is not the code", () => {
		assert.throws(() => update({ root, from: folder({ "x.txt": "x" }) }));
	});

	test("protects libraries.json, .keys, .env files and node_modules", () => {
		for (const path of [
			"libraries.json",
			".keys/a",
			".env",
			".env.production",
			"a/node_modules/b",
			".git/config",
		])
			assert.equal(isProtected(path), true, path);
		for (const path of [
			"libraries.example.json",
			"docs/.env.md",
			"scripts/x.mjs",
		])
			assert.equal(isProtected(path), false, path);
	});

	test("the command refuses to run in a git clone", () => {
		const script = fileURLToPath(
			new URL("../update-code.mjs", import.meta.url),
		);
		const run = spawnSync(process.execPath, [script, "--dry-run"], {
			encoding: "utf8",
		});
		if (existsSync(fileURLToPath(new URL("../../.git", import.meta.url)))) {
			assert.equal(run.status, 2);
			assert.match(run.stderr, /git pull/);
		}
	});
});
