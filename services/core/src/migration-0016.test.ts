import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { DANA, SAM } from "../test/api.ts";

const COPY = "01J0KPYA00000000000000000A";
const FINCH = "01J0COMMUNITY0000000FINCH";

type Column = { name: string; dflt_value: string | null; notnull: number };

const columns = async (table: string) =>
	(await env.DB.prepare(`PRAGMA table_info(${table})`).all<Column>()).results;

describe("migration 0016", () => {
	it("0016 keeps every loan and accepts outcome 'given'", async () => {
		const names = (await columns("loans")).map((column) => column.name);
		// 0001_initial.sql, and the columns it added to loans after the table was made
		// (no later migration alters loans).
		for (const name of [
			"id",
			"copy_id",
			"borrower_id",
			"lender_id",
			"community_id",
			"status",
			"outcome",
			"message",
			"requested_at",
			"decided_at",
			"started_at",
			"due_at",
			"closed_at",
			"previous_loan_id",
			"borrower_nudged_at",
			"lender_nudged_at",
			"reminded_unanswered_at",
			"reminded_due_at",
			"reminded_overdue_at",
			"escalated_at",
			"relay_from",
			"extensions",
			"quantity",
			"of_set",
			"lost_mark",
			"relay_nudged_at",
			// 0016
			"give",
			"give_proposed_by",
			"give_proposed_at",
			"give_note",
		]) {
			expect(names, name).toContain(name);
		}
		expect(names).toHaveLength(30);

		await env.DB.prepare(
			`INSERT INTO loans (id, copy_id, borrower_id, lender_id, community_id, status, outcome, requested_at, closed_at)
			 VALUES ('01J0LOAN0000000000000GIVEN', ?, ?, ?, ?, 'completed', 'returned', 1, 2)`,
		)
			.bind(COPY, SAM, DANA, FINCH)
			.run();
		await env.DB.prepare(
			"UPDATE loans SET outcome = 'given' WHERE id = '01J0LOAN0000000000000GIVEN'",
		).run();
		const loan = await env.DB.prepare(
			"SELECT outcome, give FROM loans WHERE id = '01J0LOAN0000000000000GIVEN'",
		).first<{ outcome: string; give: number }>();
		expect(loan).toEqual({ outcome: "given", give: 0 });

		await expect(
			env.DB.prepare("UPDATE loans SET outcome = 'sold'").run(),
		).rejects.toThrow();
		await expect(
			env.DB.prepare("UPDATE loans SET give = 2").run(),
		).rejects.toThrow();

		const broken = await env.DB.prepare("PRAGMA foreign_key_check").all();
		expect(broken.results).toEqual([]);

		const indexes = (
			await env.DB.prepare(
				"SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'loans'",
			).all<{ name: string }>()
		).results.map((row) => row.name);
		for (const name of [
			"loans_borrower",
			"loans_lender",
			"loans_due",
			"loans_relay",
			"loans_copy",
			"loans_one_active_per_copy",
			"loans_one_pending_per_copy",
			"loans_open_of_copy",
			"loans_one_open_set_loan_per_borrower",
			"loans_accepted_waiting",
			"loans_open_by_community",
			"loans_requested_waiting",
		]) {
			expect(indexes, name).toContain(name);
		}
	});

	it("0016 adds the copy and ask offer columns, all off by default", async () => {
		const copies = await columns("copies");
		const byName = (list: Column[], name: string) =>
			list.find((column) => column.name === name);
		expect(byName(copies, "paused_until")).toBeDefined();
		expect(byName(copies, "pause_extensions")?.dflt_value).toBe("0");
		expect(byName(copies, "give_away")?.dflt_value).toBe("0");
		expect(byName(copies, "given_from_loan")).toBeDefined();
		const offers = await columns("ask_offers");
		expect(byName(offers, "give")?.dflt_value).toBe("0");
	});
});
