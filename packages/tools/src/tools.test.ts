import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
	KINDS,
	adminTools,
	kindOf,
	memberTools,
	moderatorTools,
} from "./index.ts";

const every = (type: "books" | "things") => [
	...memberTools(type),
	...moderatorTools(type),
	...adminTools(type),
];

describe.each(["books", "things"] as const)("a library of %s", (type) => {
	it("offers each tool once, every one of them classified", () => {
		const names = every(type).map((tool) => tool.name);
		expect(new Set(names).size).toBe(names.length);
		for (const name of names) expect(() => kindOf(name)).not.toThrow();
	});

	it("describes every input as JSON Schema, for WebMCP", () => {
		for (const tool of every(type)) {
			const schema = z.toJSONSchema(z.object(tool.input));
			expect(schema.type).toBe("object");
		}
	});
});

it("classifies nothing that is not a tool", () => {
	const offered = new Set(
		[...every("books"), ...every("things")].map((tool) => tool.name),
	);
	expect(Object.keys(KINDS).filter((name) => !offered.has(name))).toEqual([]);
});

it("says to ask first on anything that changes something", () => {
	expect(kindOf("list_my_shelf").note).toBeNull();
	expect(kindOf("add_copy").note).toMatch(/yes first/);
	expect(kindOf("request_loan").note).toMatch(/another member/);
});

describe.each(["books", "things"] as const)(
	"gifts in a library of %s",
	(type) => {
		const find = (name: string) =>
			memberTools(type).find((tool) => tool.name === name)!;
		const record = () => {
			const calls: {
				path: string;
				init?: { method?: string; body?: object } | undefined;
			}[] = [];
			const call = async (
				path: string,
				init?: { method?: string; body?: object },
			) => {
				calls.push({ path, init });
				return { status: 204, body: null as never };
			};
			return {
				calls,
				use: { call, upload: async () => ({ status: 201, body: {} }) },
			};
		};

		it("calls each route with the right method and body", async () => {
			const { calls, use } = record();
			await find("ask_to_keep").run({ loanId: "L1", note: "Loved it" }, use);
			await find("ask_to_keep").run({ loanId: "L1" }, use);
			await find("answer_keep").run({ loanId: "L1", yes: true }, use);
			await find("withdraw_keep").run({ loanId: "L1" }, use);
			await find("set_give_away").run({ copyId: "C1", giveAway: true }, use);
			await find("extend_pause").run({ copyId: "C1" }, use);
			await find("report_missed_handoff").run({ loanId: "L1" }, use);
			await find("update_copy").run({ copyId: "C1", giveAway: false }, use);
			expect(calls).toEqual([
				{
					path: "/v1/loans/L1/give",
					init: { method: "POST", body: { note: "Loved it" } },
				},
				{ path: "/v1/loans/L1/give", init: { method: "POST", body: {} } },
				{
					path: "/v1/loans/L1/give/answer",
					init: { method: "POST", body: { yes: true } },
				},
				{ path: "/v1/loans/L1/give/withdraw", init: { method: "POST" } },
				{
					path: "/v1/copies/C1",
					init: { method: "PATCH", body: { giveAway: true } },
				},
				{ path: "/v1/copies/C1/pause/extend", init: { method: "POST" } },
				{ path: "/v1/loans/L1/handoff/missed", init: { method: "POST" } },
				{
					path: "/v1/copies/C1",
					init: { method: "PATCH", body: { giveAway: false } },
				},
			]);
		});

		it("describes the 30 days and who decides, in the library's words", () => {
			for (const name of ["ask_to_keep", "answer_keep", "set_give_away"])
				expect(find(name).description).toMatch(/30 days/);
			expect(find("answer_keep").description).toMatch(/owner/);
			// Either side may propose; the roles are not fixed.
			expect(find("ask_to_keep").description).toMatch(/borrower/);
			expect(find("ask_to_keep").description).toMatch(/owner/);
			expect(find("withdraw_keep").description).not.toMatch(/as the borrower/i);
			expect(find("extend_pause").description).toMatch(/gift/);
			expect(find("extend_pause").description).toMatch(/2 times/);
			expect(find("report_missed_handoff").description).toMatch(/moderators/);
			expect(find("ask_to_keep").description).toMatch(
				type === "books" ? /shelf/ : /library/,
			);
		});

		it("classifies them as the brief says", () => {
			for (const name of [
				"ask_to_keep",
				"answer_keep",
				"report_missed_handoff",
			])
				expect(kindOf(name).kind).toBe("others");
			expect(kindOf("answer_keep").destructive).toBe(true);
			for (const name of ["withdraw_keep", "set_give_away", "extend_pause"])
				expect(kindOf(name).kind).toBe("own");
		});
	},
);

describe("the moderators' tag tools", () => {
	const named = (name: string) => {
		const found = moderatorTools("books").find((tool) => tool.name === name);
		if (!found) throw new Error(`no tool ${name}`);
		return found;
	};
	const takes = (name: string, input: unknown) =>
		z.object(named(name).input).safeParse(input).success;
	/** Runs a tool, and says what it asked of core. */
	const asked = async (name: string, input: Record<string, unknown>) => {
		const calls: unknown[][] = [];
		await named(name).run(input as never, {
			call: (async (...args: unknown[]) => {
				calls.push(args);
				return { status: 200, body: {} };
			}) as never,
			upload: (async () => ({ status: 200, body: {} })) as never,
		});
		return calls;
	};

	it("take a tag's labels keyed by language code, one being enough", () => {
		const tag = { namespace: "genre", value: "poetry" };
		expect(takes("add_tag", { ...tag, labels: { he: "שירה" } })).toBe(true);
		expect(
			takes("add_tag", { ...tag, labels: { en: "Poetry", "pt-br": "Poesia" } }),
		).toBe(true);
		// A list of labels, or one label with no language, is the old shape.
		expect(takes("add_tag", { ...tag, labels: "Poetry" })).toBe(false);
		expect(takes("add_tag", { ...tag, label: "Poetry" })).toBe(false);
		expect(takes("add_tag", { ...tag, labels: { HE: "שירה" } })).toBe(false);
		expect(takes("add_tag", { ...tag, labels: { he: "" } })).toBe(false);
		expect(takes("add_tag", { ...tag, labels: { he: "x".repeat(41) } })).toBe(
			false,
		);
	});

	it("take a group's labels the same way, when a tag opens a new group", () => {
		expect(
			takes("add_tag", {
				namespace: "mood",
				namespaceLabels: { he: "אווירה" },
				value: "calm",
				labels: { he: "רגוע" },
			}),
		).toBe(true);
		expect(takes("rename_tag_group", { namespace: "genre" })).toBe(false);
		expect(
			takes("rename_tag_group", { namespace: "genre", labels: { en: "Kind" } }),
		).toBe(true);
	});

	it("leave a tag's labels alone when an edit names none", () => {
		expect(takes("edit_tag", { tag: "genre:poetry", value: "verse" })).toBe(
			true,
		);
	});

	it("send the labels to core as they were given", async () => {
		const labels = { he: "שירה" };
		expect(
			await asked("add_tag", { namespace: "genre", value: "poetry", labels }),
		).toEqual([
			[
				"/v1/admin/tags",
				{
					method: "POST",
					body: { namespace: "genre", value: "poetry", labels },
				},
			],
		]);
		expect(await asked("edit_tag", { tag: "genre:poetry", labels })).toEqual([
			["/v1/admin/tags/genre%3Apoetry", { method: "PATCH", body: { labels } }],
		]);
		expect(
			await asked("rename_tag_group", { namespace: "genre", labels }),
		).toEqual([
			["/v1/admin/tag-namespaces/genre", { method: "PATCH", body: { labels } }],
		]);
	});
});
