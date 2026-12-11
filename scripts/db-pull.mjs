#!/usr/bin/env node
// Pull a library's production D1 into local development, on demand:
//   npm run db:pull                        # the manifest's last library, all three databases
//   npm run db:pull -- core                # one of: core, metadata, convo
//   npm run db:pull -- --library staging   # another library in the manifest
//
// A copy of each (schema, rows and migration history) replaces the local
// database. It is read table by table (scripts/copy-database.mjs), never
// exported: an export stops the library's own queries until it is done.
// Sessions, sign-in links, API tokens and consent codes are not read at all:
// they never leave production. Covers keep pointing at the public
// bucket, so nothing else needs copying. Stop `npm run dev` first.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copy, CREDENTIALS, reader } from "./copy-database.mjs";
import {
	configFor,
	library,
	manifest,
	npx,
	root,
	sharedConfigFor,
} from "./libraries.mjs";

const stateDir = process.env.CDL_STATE_DIR ?? ".wrangler/state";
// Whichever library is pulled, it lands in the local databases, named as the
// templates name them; metadata is shared by all.
const args = process.argv.slice(2);
const at = args.indexOf("--library");
const data = manifest();
const from = library(
	data,
	at >= 0 ? args[at + 1] : data.libraries[data.libraries.length - 1].slug,
);
const databases = {
	core: {
		name: "cdl-core",
		remote: `${from.slug}-core`,
		remoteConfig: () => configFor(data, from.slug, "core"),
		config: "services/core/wrangler.jsonc",
	},
	metadata: {
		name: "cdl-metadata",
		remote: "cdl-metadata",
		remoteConfig: () => sharedConfigFor(data, "metadata"),
		config: "services/metadata/wrangler.jsonc",
	},
	convo: {
		name: "cdl-convo",
		remote: `${from.slug}-convo`,
		remoteConfig: () => configFor(data, from.slug, "convo"),
		config: "services/convo/wrangler.jsonc",
	},
};
const SCRUB = {
	core: [
		"DELETE FROM sessions",
		"DELETE FROM magic_links",
		"DELETE FROM consent_codes",
		"DELETE FROM access_tokens",
		"UPDATE invites SET token_sealed = NULL",
		// A local change would otherwise send members' real webhooks a signed
		// event, and their devices a push, from a laptop.
		"DELETE FROM webhook_deliveries",
		"UPDATE webhooks SET disabled_at = unixepoch(), secret = ''",
		"DELETE FROM push_subscriptions",
		"DELETE FROM pending_emails",
	],
};

const picked = args.filter((arg) => arg in databases);
const targets = picked.length ? picked : Object.keys(databases);

// A running dev server holds the SQLite files open; replacing them underneath it corrupts both.
if (!process.env.CDL_STATE_DIR && devServerRunning()) {
	console.error("Stop `npm run dev` (port 8787 is in use) before pulling.");
	process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "cdl-pull-"));
// Until it is imported and scrubbed, the dump holds production sessions and
// tokens: it never stays behind, however the run ends (a failed step or Ctrl-C).
const clean = () => rmSync(work, { recursive: true, force: true });
process.on("SIGINT", () => {
	clean();
	process.exit(130);
});
try {
	for (const key of targets) {
		const { name, remote, remoteConfig, config } = databases[key];
		const local = [
			"d1",
			"execute",
			name,
			"--local",
			"--persist-to",
			stateDir,
			"-c",
			config,
		];
		const dump = join(work, `${name}.sql`);

		console.log(`[${key}] reading ${remote} from production…`);
		const at = remoteConfig();
		// Every table first, then the rows, with foreign keys deferred to the
		// end of the batch: a row can point at a table that comes later.
		writeFileSync(
			dump,
			await copy({
				run: reader((command) =>
					execFileSync(
						npx[0],
						[
							...npx.slice(1),
							"wrangler",
							"d1",
							"execute",
							remote,
							"--remote",
							"--json",
							"-c",
							at,
							"--command",
							command,
						],
						{
							cwd: root,
							encoding: "utf8",
							stdio: ["ignore", "pipe", "inherit"],
							maxBuffer: 1024 * 1024 * 1024,
						},
					),
				),
				...CREDENTIALS[key],
			}),
		);

		console.log(`[${key}] replacing local ${name}…`);
		dropAllTables(local);
		wrangler([...local, "--file", dump]);
		if (SCRUB[key]?.length)
			wrangler([...local, "--command", SCRUB[key].join("; ")]);
		console.log(`[${key}] done${SCRUB[key] ? " (credentials scrubbed)" : ""}`);
	}
} finally {
	clean();
}
console.log(
	"Local databases now mirror production. Sign in locally with your own email (DEV_AUTH prints the link).",
);

/** Empty the local database in place (the file may be open elsewhere; dropping tables is safe). */
function dropAllTables(local) {
	const listing = spawnSync(
		npx[0],
		[
			...npx.slice(1),
			"wrangler",
			...local,
			"--json",
			"--command",
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
		],
		{ cwd: root, encoding: "utf8" },
	);
	if (listing.status !== 0) {
		// With --json, wrangler reports its own errors on stdout, as {"error": {"text"}}.
		let reason;
		try {
			reason = JSON.parse(listing.stdout).error.text;
		} catch {
			reason = listing.stderr?.trim() || listing.error?.message;
		}
		throw new Error(reason || `wrangler exited with ${listing.status}`);
	}
	let tables = [];
	try {
		tables = JSON.parse(listing.stdout)[0].results.map((row) => row.name);
	} catch {
		return; // unexpected output shape, nothing we can safely drop
	}
	if (!tables.length) return;
	wrangler([
		...local,
		"--command",
		[
			"PRAGMA defer_foreign_keys = true",
			...tables.map((table) => `DROP TABLE IF EXISTS "${table}"`),
		].join("; "),
	]);
}

function wrangler(args) {
	execFileSync(npx[0], [...npx.slice(1), "wrangler", ...args], {
		cwd: root,
		stdio: ["ignore", "ignore", "inherit"],
	});
}

function devServerRunning() {
	const probe = spawnSync("lsof", ["-nP", "-iTCP:8787", "-sTCP:LISTEN"], {
		encoding: "utf8",
	});
	return (probe.stdout ?? "").trim().split("\n").filter(Boolean).length > 1;
}
