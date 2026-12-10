import { applyD1Migrations, env } from "cloudflare:test";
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
			"loans_give_active",
		]) {
			expect(indexes, name).toContain(name);
		}
	});

	it("0016 adds the copy and ask offer columns, all off by default", async () => {
		const copies = await columns("copies");
		const byName = (list: Column[], name: string) =>
			list.find((column) => column.name === name);
		expect(byName(copies, "paused_until")).toBeDefined();
		expect(byName(copies, "shelf_notice_at")).toBeDefined();
		expect(byName(copies, "pause_extensions")?.dflt_value).toBe("0");
		expect(byName(copies, "give_away")?.dflt_value).toBe("0");
		expect(byName(copies, "given_from_loan")).toBeDefined();
		const offers = await columns("ask_offers");
		expect(byName(offers, "give")?.dflt_value).toBe("0");
		expect(byName(copies, "pause_extensions")?.notnull).toBe(1);
		await expect(
			env.DB.prepare("UPDATE copies SET give_away = 2").run(),
		).rejects.toThrow();
		await expect(
			env.DB.prepare("UPDATE copies SET pause_extensions = NULL").run(),
		).rejects.toThrow();
	});

	it("0016 run over a library with data keeps every row of loans and of what refers to it", async () => {
		const db = env.MIGRATION_DB;
		const before = env.TEST_MIGRATIONS.filter(
			(migration) => !migration.name.startsWith("0016"),
		);
		await applyD1Migrations(db, before);

		const L1 = "01J0LOAN00000000000000001";
		const L2 = "01J0LOAN00000000000000002";
		await db.batch([
			db
				.prepare(
					`INSERT INTO communities (id, slug, name, centre_lat, centre_lng, radius_m, join_policy, loan_days, created_at)
				 VALUES (?, 'our-street', 'Our Street', 51.6, -0.19, 3000, 'invite', 21, 1)`,
				)
				.bind(FINCH),
			db
				.prepare(
					`INSERT INTO members (id, email, display_name, area_lat, area_lng, area_label, locale, created_at) VALUES
				 (?, 'dana@example.com', 'Dana', 51.6, -0.19, 'A', 'en', 1),
				 (?, 'sam@example.com', 'Sam', 51.6, -0.19, 'B', 'en', 1)`,
				)
				.bind(DANA, SAM),
			db.prepare(
				`INSERT INTO works (id, title, authors, search_key, created_at) VALUES ('W1', 'Oz', '[]', 'oz', 1)`,
			),
			db.prepare(
				`INSERT INTO editions (id, work_id, isbn13, title, search_key, created_at) VALUES ('E1', 'W1', '9780000000001', 'Oz', 'oz', 1)`,
			),
			db
				.prepare(
					`INSERT INTO copies (id, edition_id, owner_id, state, holder_id, condition, lending, created_at)
				 VALUES (?, 'E1', ?, 'shelved', ?, 'good', 'lendable', 1)`,
				)
				.bind(COPY, DANA, DANA),
			db
				.prepare(
					`INSERT INTO loans (id, copy_id, borrower_id, lender_id, community_id, status, outcome, message, requested_at, started_at, due_at, closed_at, extensions, lost_mark)
				 VALUES (?, ?, ?, ?, ?, 'completed', 'returned', 'hello', 1, 2, 3, 4, 1, 'x')`,
				)
				.bind(L1, COPY, SAM, DANA, FINCH),
			db
				.prepare(
					`INSERT INTO loans (id, copy_id, borrower_id, lender_id, community_id, status, requested_at, previous_loan_id, quantity, relay_from)
				 VALUES (?, ?, ?, ?, ?, 'requested', 5, ?, 1, ?)`,
				)
				.bind(L2, COPY, SAM, DANA, FINCH, L1, DANA),
			db
				.prepare(
					`INSERT INTO handoffs (id, loan_id, direction, day, period, proposed_by, status, created_at)
				 VALUES ('H1', ?, 'out', '2026-01-01', 'morning', ?, 'proposed', 1)`,
				)
				.bind(L2, SAM),
			db
				.prepare(
					`INSERT INTO reports (id, community_id, reporter_id, loan_id, kind, status, created_at)
				 VALUES ('R1', ?, ?, ?, 'damage', 'open', 1)`,
				)
				.bind(FINCH, SAM, L1),
			db
				.prepare(
					`INSERT INTO asks (id, community_id, member_id, what, needed_by, days, status, created_at, expires_at)
				 VALUES ('A1', ?, ?, 'a saw', 'today', 3, 'open', 1, 9)`,
				)
				.bind(FINCH, SAM),
			db
				.prepare(
					`INSERT INTO ask_offers (id, ask_id, member_id, name, come, day, status, copy_id, loan_id, created_at)
				 VALUES ('O1', 'A1', ?, 'saw', 'now', '2026-01-01', 'taken', ?, ?, 1)`,
				)
				.bind(DANA, COPY, L1),
			db
				.prepare(
					`INSERT INTO held_notices (id, loan_id, message, send_at) VALUES ('N1', ?, 'hi', 7)`,
				)
				.bind(L2),
		]);

		const children = [
			"handoffs",
			"reports",
			"ask_offers",
			"held_notices",
			"copies",
			"asks",
		] as const;
		type Rows = Record<string, unknown>[];
		const read = async () => {
			const tables: Record<string, Rows> = {};
			for (const table of ["loans", ...children]) {
				tables[table] = (
					await db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()
				).results;
			}
			return tables as Record<string, Rows> &
				Record<"loans" | (typeof children)[number], Rows>;
		};
		const was = await read();
		expect(was.loans).toHaveLength(2);
		expect(was.held_notices).toHaveLength(1);

		await applyD1Migrations(db, env.TEST_MIGRATIONS);

		const now = await read();
		// The new columns are the only difference: take them off and the rows are the same.
		const GIVE = ["give", "give_proposed_by", "give_proposed_at", "give_note"];
		const COPY_NEW = [
			"paused_until",
			"pause_extensions",
			"shelf_notice_at",
			"give_away",
			"given_from_loan",
		];
		const strip = (rows: Record<string, unknown>[], drop: string[]) =>
			rows.map((row) =>
				Object.fromEntries(
					Object.entries(row).filter(([key]) => !drop.includes(key)),
				),
			);
		expect(strip(now.loans, GIVE)).toEqual(was.loans);
		expect(strip(now.copies, COPY_NEW)).toEqual(was.copies);
		expect(strip(now.ask_offers, ["give"])).toEqual(was.ask_offers);
		for (const table of [
			"handoffs",
			"reports",
			"held_notices",
			"asks",
		] as const) {
			expect(now[table], table).toEqual(was[table]);
		}
		expect(
			(await db.prepare("PRAGMA foreign_key_check").all()).results,
		).toEqual([]);
	});
});
