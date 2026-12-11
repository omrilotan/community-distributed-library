import { describe, expect, it } from "vitest";
import { coverage, leaves, report } from "./coverage.ts";
import { packs } from "./index.ts";

const english = {
	meta: { name: "English", dir: "ltr", script: "latin" },
	web: {
		hello: "Hello",
		count: (n: number) => `${n} books`,
		days: ["Sun", "Mon"],
	},
	things: { hello: "Hello, thing" },
	pages: {
		about: {
			title: "About",
			steps: [["One", "First"]],
			open: { body: "Open" },
		},
	},
	tags: { fiction: "Fiction" },
	emails: { invitation: () => ({ subject: "Come" }) },
};

describe("leaves", () => {
	it("names every string, list and function once, by its path", () => {
		expect(leaves(english.web)).toEqual(["hello", "count", "days"]);
		expect(leaves(english.pages)).toEqual([
			"about.title",
			"about.steps",
			"about.open.body",
		]);
	});
});

describe("coverage", () => {
	it("is whole for a language that has every string", () => {
		expect(coverage(english, english)).toEqual({
			total: 9,
			translated: 9,
			missing: {},
			unknown: {},
		});
	});

	it("names what a partial language lacks, file by file", () => {
		const some = {
			meta: { name: "Zz", dir: "ltr", script: "latin" },
			web: { hello: "Hej" },
			pages: { about: { title: "Om" } },
		};
		expect(coverage(english, some)).toEqual({
			total: 9,
			translated: 2,
			missing: {
				"web.ts": ["count", "days"],
				"things.ts": ["hello"],
				"pages.ts": ["about.steps", "about.open.body"],
				"tags.ts": ["fiction"],
				"emails.ts": ["invitation"],
			},
			unknown: {},
		});
	});

	it("does not count an empty list or a blank string as translated", () => {
		const blank = { web: { hello: "   ", count: english.web.count, days: [] } };
		expect(coverage(english, blank).missing["web.ts"]).toEqual([
			"hello",
			"days",
		]);
	});

	it("says which names a language has that English does not", () => {
		const extra = { ...english, tags: { fiction: "Fikcio", ficton: "Fikcio" } };
		expect(coverage(english, extra).unknown).toEqual({
			"tags.ts": ["ficton"],
		});
	});

	it("does not count an empty string as translated", () => {
		const blank = { web: { hello: "", count: english.web.count } };
		expect(coverage(english, blank).missing["web.ts"]).toEqual([
			"hello",
			"days",
		]);
	});
});

describe("report", () => {
	it("says every complete language built here is whole", () => {
		const lines = report(packs);
		expect(lines[0]).toMatch(/^en  English  the reference: \d+ strings$/);
		expect(lines.join("\n")).toMatch(
			/^he\s+עברית\s+complete: \d+ of \d+ \(100%\)$/m,
		);
	});

	it("lists what a partial language lacks under its line", () => {
		const lines = report({
			fallback: english,
			complete: {},
			partial: {
				zz: {
					meta: { name: "Zz", dir: "ltr", script: "latin" },
					web: { hello: "Hej" },
				},
			},
		});
		expect(lines).toEqual([
			"en  English  the reference: 9 strings",
			"zz  Zz  partial: 1 of 9 (11%)",
			"    web.ts, 2 missing:",
			"        count",
			"        days",
			"    things.ts, 1 missing:",
			"        hello",
			"    pages.ts, 3 missing (a page counts only when it is whole):",
			"        about.title",
			"        about.steps",
			"        about.open.body",
			"    tags.ts, 1 missing:",
			"        fiction",
			"    emails.ts, 1 missing:",
			"        invitation",
		]);
	});
});
