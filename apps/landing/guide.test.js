import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const ORIGIN = "https://community-distributed-library.com";
let html;
let markdown;

describe("the guide page, built from docs/self-hosting.md", () => {
	before(() => {
		execFileSync(process.execPath, ["build.mjs"], {
			cwd: here,
			stdio: "ignore",
		});
		html = readFileSync(`${here}dist/guide.html`, "utf8");
		markdown = readFileSync(`${here}dist/guide.md`, "utf8");
	});

	it("says what it is to search engines and link previews", () => {
		assert.match(html, /<title>[^<]*Run your own library[^<]*<\/title>/);
		assert.match(html, /<meta\s+name="description"\s+content="[^"]{60,}"/);
		assert.match(
			html,
			new RegExp(`<link\\s+rel="canonical"\\s+href="${ORIGIN}/guide"`),
		);
		assert.match(
			html,
			new RegExp(`property="og:url"\\s+content="${ORIGIN}/guide"`),
		);
		assert.match(html, /name="twitter:card"\s+content="summary_large_image"/);
		const image = /property="og:image"\s+content="([^"]+)"/.exec(html)?.[1];
		assert.ok(image?.startsWith(`${ORIGIN}/images/`));
		assert.ok(existsSync(`${here}site${new URL(image).pathname}`), image);
	});

	it("describes its steps as structured data, from the guide's own headings", () => {
		const blocks = [
			...html.matchAll(
				/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
			),
		].map(([, json]) => JSON.parse(json));
		const howTo = blocks.find((block) => block["@type"] === "HowTo");
		assert.ok(howTo, "a HowTo block");
		const source = readFileSync(`${here}../../docs/self-hosting.md`, "utf8");
		const steps = [...source.matchAll(/^## \d+\. (.+)$/gm)].length;
		assert.ok(steps >= 3);
		assert.equal(howTo.step.length, steps);
		assert.equal(
			howTo.step[0].url,
			`${ORIGIN}/guide#${howTo.step[0].url.split("#")[1]}`,
		);
	});

	it("closes the setup with its picture, before the reference sections", () => {
		const steps = [...html.matchAll(/<h2 id="([^"]+)" class="step-heading"/g)];
		const last = html.indexOf(steps.at(-1)[0]);
		const card = html.indexOf('class="guide-end"');
		const next = html.indexOf("<h2", last + 1);
		assert.ok(
			card > last && card < next,
			"the card sits between the last step and the next section",
		);
		assert.ok(html.indexOf("<h2", next + 1) > next, "sections follow the card");
	});

	it("leads every link on the page somewhere", () => {
		const ids = new Set(
			[...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id),
		);
		for (const [, target] of html.matchAll(/href="#([^"]+)"/g))
			assert.ok(ids.has(target), `#${target} has no heading`);
		assert.doesNotMatch(
			html,
			/href="(?!https?:|#|\/|mailto:)[^"]+"/,
			"no link relative to the repository",
		);
	});

	it("shows every picture the guide has, from the site itself", () => {
		const sources = [...html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map(
			([, src]) => src,
		);
		assert.ok(sources.length >= 5);
		for (const src of sources) {
			assert.ok(src.startsWith("/"), src);
			assert.ok(existsSync(`${here}dist${src}`), src);
		}
	});

	it("lists its contents once in Markdown, though the page shows them twice", () => {
		// The page has the list behind a button on a phone and beside the text
		// on a desktop; a reader of the Markdown gets it once.
		assert.equal(markdown.split("On this page").length - 1, 1);
		assert.equal(markdown.split("(#what-you-need)").length - 1, 1);
	});

	it("writes a step's number apart from its name in Markdown", () => {
		// "1\." is how Markdown writes a number that does not start a list.
		assert.match(markdown, /^\* \[1\\\. Get the code\]\(#1-get-the-code\)$/m);
		assert.match(markdown, /^## Step 1: Get the code$/m);
		assert.doesNotMatch(markdown, /\d(Step|Get the code)/);
	});

	it("has a Markdown twin, a sitemap entry and a place in llms.txt", () => {
		assert.match(markdown, new RegExp(`url: ${ORIGIN}/guide`));
		assert.match(
			readFileSync(`${here}dist/sitemap.xml`, "utf8"),
			new RegExp(`<loc>${ORIGIN}/guide</loc>`),
		);
		assert.match(
			readFileSync(`${here}dist/llms.txt`, "utf8"),
			new RegExp(`\\(${ORIGIN}/guide\\)`),
		);
	});

	it("is the guide the rest of the site points to", () => {
		for (const page of ["index.html", "open-a-library.html", "developers.html"])
			assert.doesNotMatch(
				readFileSync(`${here}site/${page}`, "utf8"),
				/blob\/main\/docs\/self-hosting\.md/,
				page,
			);
	});
});
