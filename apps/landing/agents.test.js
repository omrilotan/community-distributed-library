import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = `${here}../../`;
const ORIGIN = "https://community-distributed-library.com";
const RAW =
	"https://raw.githubusercontent.com/omrilotan/community-distributed-library/main/";
const BLOB =
	"https://github.com/omrilotan/community-distributed-library/blob/main/";
const SKILL = ".claude/skills/open-a-library/SKILL.md";
const PAGES = ["index", "assistants", "open-a-library", "developers", "guide"];

const read = (file) => readFileSync(`${here}dist/${file}`, "utf8");
const data = (html, type) =>
	[
		...html.matchAll(
			/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
		),
	]
		.map(([, json]) => JSON.parse(json))
		.find((block) => block["@type"] === type);

describe("what the site tells an agent", () => {
	before(() => {
		execFileSync(process.execPath, ["build.mjs"], {
			cwd: here,
			stdio: "ignore",
		});
	});

	describe("/.well-known/ard.json (Agentic Resource Discovery, v0.91)", () => {
		let entries;
		before(() => {
			({ entries } = JSON.parse(read(".well-known/ard.json")));
		});

		it("lists the skill that opens a library, at a file this repository has", () => {
			const skill = entries.find(
				(entry) => entry.type === "application/agent-skills+md",
			);
			assert.equal(skill.url, `${RAW}${SKILL}`);
			assert.ok(existsSync(`${root}${SKILL}`));
		});

		it("gives every entry what the specification requires", () => {
			assert.ok(entries.length > 0);
			for (const entry of entries) {
				// urn:air:<publisher>:<name>[:<kind>], the publisher this domain.
				assert.match(
					entry.identifier,
					/^urn:air:community-distributed-library\.com:[^:]+(:[^:]+)?$/,
				);
				assert.ok(entry.displayName);
				assert.match(entry.type, /^application\/[a-z0-9.+-]+$/);
				assert.equal("url" in entry !== "data" in entry, true, "url or data");
				assert.ok(entry.description);
			}
		});

		it("gives every entry two to five things a person might ask", () => {
			for (const { representativeQueries: queries } of entries) {
				assert.ok(queries.length >= 2 && queries.length <= 5);
				for (const query of queries) assert.equal(typeof query, "string");
			}
		});

		it("has distinct identifiers", () => {
			const ids = entries.map((entry) => entry.identifier);
			assert.equal(new Set(ids).size, ids.length);
		});

		it("is not served under the name before this one", () => {
			assert.equal(
				existsSync(`${here}dist/.well-known/ai-catalog.json`),
				false,
			);
		});

		it("is named in robots.txt", () => {
			assert.match(
				read("robots.txt"),
				new RegExp(`^Agentmap: ${ORIGIN}/\\.well-known/ard\\.json$`, "m"),
			);
		});
	});

	for (const page of PAGES) {
		it(`${page}: the page names its Markdown twin and the manifest`, () => {
			const html = read(`${page}.html`);
			const twin =
				/<link rel="alternate" type="text\/markdown" href="([^"]+)" \/>/.exec(
					html,
				)?.[1];
			assert.equal(twin, `/${page}.md`);
			assert.ok(existsSync(`${here}dist${twin}`));
			assert.match(
				html,
				/<link rel="ard" href="\/\.well-known\/ard\.json" \/>/,
			);
		});
	}

	it("the page nobody asked for names no twin", () => {
		assert.doesNotMatch(read("404.html"), /rel="alternate"/);
	});

	it("llms.txt points a coding agent at the skill and at the manifest", () => {
		const llms = read("llms.txt");
		assert.ok(llms.includes(`${RAW}${SKILL}`));
		assert.ok(llms.includes(`${ORIGIN}/.well-known/ard.json`));
	});

	it("the guide points any coding agent at the skill, on GitHub", () => {
		assert.ok(read("guide.html").includes(`href="${BLOB}${SKILL}"`));
		assert.ok(read("guide.md").includes(`${BLOB}${SKILL}`));
	});

	describe("whether a library suits a street (/open-a-library)", () => {
		let questions;
		before(() => {
			questions = data(read("open-a-library.html"), "FAQPage").mainEntity;
		});

		it("answers who it suits, who it does not, and what it asks", () => {
			const asked = questions.map((question) => question.name).join("\n");
			assert.match(asked, /right for/i);
			assert.match(asked, /wrong/i);
			assert.match(asked, /group chat/i);
			assert.match(asked, /limits/i);
		});

		it("says the same in the Markdown twin", () => {
			const markdown = read("open-a-library.md");
			for (const { name } of questions)
				assert.ok(markdown.includes(name), name);
		});

		it("is summed up in llms.txt", () => {
			assert.match(read("llms.txt"), /^- Who it suits:/m);
		});
	});
});
