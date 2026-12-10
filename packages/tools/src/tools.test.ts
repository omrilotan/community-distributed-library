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
