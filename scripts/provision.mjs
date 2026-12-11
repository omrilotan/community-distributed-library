#!/usr/bin/env node
// Open a new library: make its Cloudflare resources, add it to the manifest,
// deploy it, set its secrets, make its first admin, and set up the alerts
// (scripts/observe.mjs). Usage:
//
//   node scripts/provision.mjs <slug> --host <host> --name "<name>" \
//     --centre <lat,lng> --admin <email> [--type books|things] \
//     [--from-name "<sender>"] [--address <email>] [--zone-id <id>]
//     [--no-backups] [--dry-run]
//
// Run it again after a failure: what exists already is found and kept.
//
// Needs CLOUDFLARE_API_TOKEN in the environment (see docs/self-hosting.md).
// The account is the one the token reaches, or CLOUDFLARE_ACCOUNT_ID when it
// reaches several.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { randomBytes, webcrypto } from "node:crypto";
import { configFor, manifestPath, npx, root } from "./libraries.mjs";
import { codes } from "../packages/languages/src/codes.ts";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		host: { type: "string" },
		name: { type: "string" },
		centre: { type: "string" },
		radius: { type: "string", default: "3000" },
		admin: { type: "string" },
		type: { type: "string", default: "books" },
		"from-name": { type: "string" },
		address: { type: "string" },
		"zone-id": { type: "string" },
		// No nightly database snapshot, and no bucket to keep it in.
		"no-backups": { type: "boolean", default: false },
		"dry-run": { type: "boolean", default: false },
	},
});
const [slug] = positionals;
const fail = (message) => {
	console.error(`✗ ${message}`);
	process.exit(1);
};
if (!slug || !/^[a-z][a-z0-9-]{1,39}$/.test(slug))
	fail("Give the library a slug: lowercase letters, digits and dashes.");
for (const key of ["host", "name", "centre", "admin"])
	if (!values[key]) fail(`--${key} is missing.`);
if (!["books", "things"].includes(values.type))
	fail("--type is books or things.");
const centre = values.centre.split(",").map(Number);
if (centre.length !== 2 || centre.some((n) => !Number.isFinite(n)))
	fail("--centre is latitude,longitude, for example 51.6012,-0.1924.");
const radius = Number(values.radius);
if (!Number.isInteger(radius) || radius <= 0)
	fail("--radius is a whole number of metres, for example 3000.");
if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(values.host))
	fail("--host is a domain name, for example our-street.example.org.");
const admin = values.admin.trim().toLowerCase();
const dry = values["dry-run"];
if (!process.env.CLOUDFLARE_API_TOKEN && !dry)
	fail("CLOUDFLARE_API_TOKEN is not set.");

// The manifest: this operator's, or a new one for a first library.
const path = manifestPath().endsWith("libraries.example.json")
	? `${root}libraries.json`
	: manifestPath();
const data = existsSync(path)
	? JSON.parse(readFileSync(path, "utf8"))
	: { accountId: process.env.CLOUDFLARE_ACCOUNT_ID, shared: {}, libraries: [] };
data.accountId ||= await onlyAccount();
if (data.libraries.some((entry) => entry.slug === slug && entry.provisioned))
	fail(`${slug} is already open.`);

const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: data.accountId };

/** The one Cloudflare account the token reaches. */
async function onlyAccount() {
	if (dry) return "<account id>";
	const reply = await fetch("https://api.cloudflare.com/client/v4/accounts", {
		headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` },
	});
	const accounts = (await reply.json()).result ?? [];
	if (accounts.length === 1) return accounts[0].id;
	fail(
		accounts.length
			? `The token reaches ${accounts.length} accounts (${accounts.map((a) => `${a.name}: ${a.id}`).join(", ")}). Set CLOUDFLARE_ACCOUNT_ID to one.`
			: "The token reaches no account. Check it has Account Settings: Read.",
	);
}
/** Runs wrangler; returns its output, or null when it failed. */
function wrangler(args, { input, quiet } = {}) {
	console.log(`$ wrangler ${args.join(" ")}`);
	if (dry) return "";
	const result = spawnSync(npx[0], [...npx.slice(1), "wrangler", ...args], {
		cwd: root,
		env,
		input,
		encoding: "utf8",
		stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
	});
	if (!quiet) process.stdout.write(result.stdout ?? "");
	if (result.status !== 0) {
		process.stderr.write(result.stderr ?? "");
		return null;
	}
	return result.stdout;
}

/** Wrangler's JSON listing; `kv namespace list` prints JSON unasked. */
function json(args) {
	const flag = args[0] === "kv" ? [] : ["--json"];
	const out = wrangler([...args, ...flag], { quiet: true });
	if (dry) return [];
	if (out === null) fail(`wrangler ${args.join(" ")} failed.`);
	return JSON.parse(out);
}

/** A D1 database by name, made if missing. */
function database(name) {
	const find = () => json(["d1", "list"]).find((db) => db.name === name);
	const found = find();
	if (found) return found.uuid;
	if (wrangler(["d1", "create", name]) === null)
		fail(`Could not create ${name}.`);
	return dry ? `<${name} id>` : find()?.uuid;
}

function bucket(name) {
	const out = wrangler(["r2", "bucket", "create", name], { quiet: true });
	// Creating one that exists fails; anything else failing is real.
	if (
		out === null &&
		!dry &&
		wrangler(["r2", "bucket", "info", name], { quiet: true }) === null
	)
		fail(`Could not create bucket ${name}.`);
}

function kv(title) {
	const find = () =>
		json(["kv", "namespace", "list"]).find((ns) => ns.title === title);
	const found = find();
	if (found) return found.id;
	if (wrangler(["kv", "namespace", "create", title]) === null)
		fail(`Could not create KV namespace ${title}.`);
	return dry ? `<${title} id>` : find()?.id;
}

/** Whether Cloudflare already sends mail from this domain. */
async function sendingOn(domain) {
	if (dry) return false;
	const zone = await findZone(domain);
	const reply = await fetch(
		`https://api.cloudflare.com/client/v4/zones/${zone.id}/email/sending/subdomains`,
		{ headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` } },
	);
	const body = await reply.json().catch(() => ({}));
	return (body.result ?? []).some(
		(entry) => entry.name === domain && entry.enabled,
	);
}

/** The zone the host is in: its id and its domain. */
let byId;
async function findZone(host) {
	// Guessing the domain as the last two labels is wrong for example.co.uk,
	// so a given zone id is asked for its name, with the guess as a fallback.
	const guess = { name: host.split(".").slice(-2).join(".") };
	if (values["zone-id"]) {
		if (dry) return { id: values["zone-id"], ...guess };
		byId ??= fetch(
			`https://api.cloudflare.com/client/v4/zones/${values["zone-id"]}`,
			{ headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` } },
		)
			.then((reply) => reply.json())
			.catch(() => ({}));
		const body = await byId;
		return body.result?.name
			? { id: values["zone-id"], name: body.result.name }
			: { id: values["zone-id"], ...guess };
	}
	if (dry) return { id: "<zone id>", ...guess };
	const labels = host.split(".");
	for (let at = 0; at < labels.length - 1; at += 1) {
		const name = labels.slice(at).join(".");
		const reply = await fetch(
			`https://api.cloudflare.com/client/v4/zones?name=${name}&account.id=${data.accountId}`,
			{ headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` } },
		);
		const body = await reply.json();
		if (body.result?.[0]?.id) return body.result[0];
	}
	fail(`No zone in this account holds ${host}. Pass --zone-id.`);
}

/** A Web Push key pair: the public half as base64url, the private as a JWK. */
async function vapid() {
	const keys = await webcrypto.subtle.generateKey(
		{ name: "ECDSA", namedCurve: "P-256" },
		true,
		["sign", "verify"],
	);
	const raw = Buffer.from(
		await webcrypto.subtle.exportKey("raw", keys.publicKey),
	);
	const { kty, crv, d, x, y } = await webcrypto.subtle.exportKey(
		"jwk",
		keys.privateKey,
	);
	return {
		publicKey: raw.toString("base64url"),
		privateJwk: JSON.stringify({ kty, crv, d, x, y }),
	};
}

/** A ULID-shaped id: 26 characters of Crockford base32. */
function ulid() {
	const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
	let time = Date.now();
	let out = "";
	for (let i = 0; i < 10; i += 1) {
		out = alphabet[time % 32] + out;
		time = Math.floor(time / 32);
	}
	for (const byte of webcrypto.getRandomValues(new Uint8Array(16)))
		out += alphabet[byte % 32];
	return out;
}

const sql = (value) => `'${String(value).replaceAll("'", "''")}'`;

function save() {
	if (dry) return console.log(JSON.stringify(data, null, 2));
	writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
	console.log(`Saved ${path}`);
}

function deploy(args) {
	console.log(`$ node scripts/deploy.mjs ${args.join(" ")}`);
	if (dry) return;
	const result = spawnSync("node", ["scripts/deploy.mjs", ...args], {
		cwd: root,
		env: { ...env, CDL_LIBRARIES: path },
		stdio: "inherit",
	});
	if (result.status !== 0) fail(`Deploy of ${args.join(" ")} failed.`);
}

// 1. The Workers every library shares, the first time.
data.shared ??= {};
const firstLibrary = !data.shared.metadata?.databaseId;
if (firstLibrary) {
	console.log("\n━━ Shared: the book lookup cache");
	data.shared.metadata = { databaseId: database("cdl-metadata") };
}

// 2. This library's storage.
console.log(`\n━━ ${slug}: storage`);
let lib = data.libraries.find((entry) => entry.slug === slug);
// A run after a failure keeps the entry's facts: a different --host would
// deploy on one host and hang the photos' domain on another.
if (lib && lib.host !== values.host)
	fail(
		`${slug} is in ${path} with host ${lib.host}. Run with --host ${lib.host}, or take the entry out first.`,
	);
// Mail goes out from the domain itself, such as our-street@example.co.uk.
const zone = await findZone(values.host);
if (!lib) {
	const keys = await vapid();
	lib = {
		slug,
		host: values.host,
		address: values.address ?? `${slug}@${zone.name}`,
		fromName: values["from-name"] ?? values.name,
		vapidPublicKey: keys.publicKey,
		...(values["no-backups"] ? { backups: false } : {}),
		databases: {},
		oauthKv: "",
	};
	// The private half stays on this machine (git ignores .keys/), so a run
	// that stops before setting the secret can set it next time.
	if (!dry) {
		mkdirSync(`${root}.keys`, { recursive: true });
		writeFileSync(`${root}.keys/${slug}.vapid.json`, keys.privateJwk, {
			mode: 0o600,
		});
	}
	data.libraries.push(lib);
}
lib.databases.core ||= database(`${slug}-core`);
lib.databases.convo ||= database(`${slug}-convo`);
lib.oauthKv ||= kv(`${slug}-oauth`);
bucket(`${slug}-images`);
if (lib.backups !== false) bucket(`${slug}-backups`);
save();

// Photos are served from images.<host>. Adding a domain already attached
// fails; anything else failing is real, so a failure is checked against the list.
const imagesHost = `images.${values.host}`;
if (
	wrangler(
		[
			"r2",
			"bucket",
			"domain",
			"add",
			`${slug}-images`,
			"--domain",
			imagesHost,
			"--zone-id",
			zone.id,
			"--force",
		],
		{ quiet: true },
	) === null &&
	!dry
) {
	const list =
		wrangler(["r2", "bucket", "domain", "list", `${slug}-images`], {
			quiet: true,
		}) ?? "";
	if (!list.toLowerCase().includes(imagesHost.toLowerCase()))
		fail(`Could not connect ${imagesHost} to ${slug}-images.`);
}

// Mail goes out through Cloudflare Email Sending, which has to be on for
// the address's domain. Turning it on adds the domain's sending records.
const mailDomain = lib.address.split("@")[1];
if (!(await sendingOn(mailDomain))) {
	if (wrangler(["email", "sending", "enable", mailDomain]) === null)
		fail(
			`Could not turn on Email Sending for ${mailDomain}: the token needs Email Sending: Edit.`,
		);
}

// 3. Its Workers, after the shared one they bind to.
console.log(`\n━━ ${slug}: Workers`);
if (firstLibrary) deploy(["shared", "metadata"]);
deploy([slug]);

// 4. Its secrets: the push key on the Worker that sends mail and pushes,
// and core's key for invite links.
console.log(`\n━━ ${slug}: secrets`);
const notify = dry ? "<notify config>" : configFor(data, slug, "notify");
const keyFile = `${root}.keys/${slug}.vapid.json`;
if (dry || existsSync(keyFile)) {
	if (
		wrangler(["secret", "put", "VAPID_PRIVATE_JWK", "-c", notify], {
			input: dry ? "" : readFileSync(keyFile, "utf8"),
		}) === null
	)
		fail(
			`Could not set VAPID_PRIVATE_JWK on ${slug}-notify. Run again to retry.`,
		);
	console.log(
		`The private push key is in ${keyFile}. Keep a copy somewhere safe: Cloudflare will not show it again.`,
	);
} else console.log(`No ${keyFile}; VAPID_PRIVATE_JWK left as it is.`);

const core = dry ? "<core config>" : configFor(data, slug, "core");
// Core's key for sealing invite links, so whoever made one can see it again
// (services/core/src/seal.ts). Set once and kept nowhere else: nothing but
// showing an older link again depends on it.
const coreSecrets = wrangler(["secret", "list", "-c", core], { quiet: true });
if (coreSecrets?.includes("INVITE_KEY"))
	console.log("INVITE_KEY is set already; left as it is.");
else if (
	wrangler(["secret", "put", "INVITE_KEY", "-c", core], {
		input: dry ? "" : randomBytes(32).toString("base64"),
		quiet: true,
	}) === null
)
	fail(`Could not set INVITE_KEY on ${slug}-core. Run again to retry.`);

// 5. The library itself, and its first admin.
console.log(`\n━━ ${slug}: the library and its first admin`);
const memberId = ulid();
const statements = [
	// A new library offers every language this code base builds, and opens
	// in English; its admin narrows that in Settings.
	`INSERT OR IGNORE INTO communities (id, slug, name, centre_lat, centre_lng, radius_m, join_policy, loan_days, type, languages_offered, created_at)
	 SELECT ${sql(ulid())}, ${sql(slug)}, ${sql(values.name)}, ${centre[0]}, ${centre[1]}, ${radius}, 'invite', 21, ${sql(values.type)}, ${sql(codes.join(","))}, unixepoch()
	 WHERE NOT EXISTS (SELECT 1 FROM communities)`,
	`INSERT OR IGNORE INTO members (id, email, display_name, locale, created_at)
	 VALUES (${sql(memberId)}, ${sql(admin)}, ${sql(admin.split("@")[0])}, 'en', unixepoch())`,
	`INSERT OR IGNORE INTO memberships (member_id, community_id, role, status, joined_at)
	 SELECT m.id, c.id, 'admin', 'active', unixepoch() FROM members m, communities c WHERE m.email = ${sql(admin)}`,
	`UPDATE memberships SET role = 'admin', status = 'active'
	 WHERE member_id = (SELECT id FROM members WHERE email = ${sql(admin)})`,
];
if (
	wrangler([
		"d1",
		"execute",
		`${slug}-core`,
		"--remote",
		"-c",
		core,
		"--command",
		statements.join(";\n"),
	]) === null
)
	fail("Could not make the library or its admin.");

lib.provisioned = true;
save();

// 6. Alerts and traces, for every library now in the manifest: its admins,
// the one just made among them, hear when it fails. A token without the
// permissions for them does not stop the library opening.
console.log(`\n━━ ${slug}: alerts`);
// The operator's MCP first (scripts/ops.mjs), so it reaches this library and
// every alert reaches it; then the alerts themselves.
console.log("$ node scripts/ops.mjs");
const opened = dry
	? { status: 0 }
	: spawnSync("node", ["scripts/ops.mjs"], {
			cwd: root,
			env: { ...env, CDL_LIBRARIES: path },
			stdio: "inherit",
		});
console.log("$ node scripts/observe.mjs");
const observed = dry
	? { status: 0 }
	: spawnSync("node", ["scripts/observe.mjs"], {
			cwd: root,
			env: { ...env, CDL_LIBRARIES: path },
			stdio: "inherit",
		});
console.log(`\n✓ ${values.name} is open at https://${values.host}`);
console.log(`  Sign in there as ${admin}.`);
if (opened.status !== 0)
	console.log(
		"! The ops MCP is not set up yet. Fix what the lines above say, then run npm run ops.",
	);
if (observed.status !== 0)
	console.log(
		"! Alerts are not set up yet. Fix what the lines above say, then run npm run observe.",
	);
