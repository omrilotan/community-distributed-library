import {
	createExecutionContext,
	env,
	waitOnExecutionContext,
} from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import {
	activeLoan,
	as,
	COPY_A,
	COPY_B,
	DANA,
	NOA,
	SAM,
	WORK,
} from "../test/api.ts";
import { give, GIFT_PAUSE_DAYS, someoneWaiting } from "./gifts.ts";

const FINCH = "01J0COMMUNITY0000000FINCH";
const AT = 1_800_000_000;

/** `give` as a route would call it, with the work it leaves running done. */
async function giving(loanId: string, at = AT) {
	const ctx = createExecutionContext();
	const given = await give(env as never, ctx, loanId, at);
	await waitOnExecutionContext(ctx);
	return given;
}

const loanRow = (id: string) =>
	env.DB.prepare("SELECT * FROM loans WHERE id = ?")
		.bind(id)
		.first<Record<string, unknown>>();

const copyRow = (id: string) =>
	env.DB.prepare("SELECT * FROM copies WHERE id = ?")
		.bind(id)
		.first<Record<string, unknown>>();

const closedAt = (loanId: string) =>
	(
		env.CONVO as unknown as { closedAt(id: string): Promise<number | null> }
	).closedAt(loanId);

afterEach(async () => {
	await env.DB.prepare("UPDATE communities SET type = 'books' WHERE id = ?")
		.bind(FINCH)
		.run();
});

describe("give", () => {
	it("gives a whole copy: new paused copy for the borrower, old one retired, loan given", async () => {
		await env.DB.prepare(
			`UPDATE copies SET condition = 'worn', details = '{"cover":"hard"}',
			        photos = '["http://covers.test/a.jpg"]', note = 'Dana''s note', loan_days = 14
			  WHERE id = ?`,
		)
			.bind(COPY_B)
			.run();
		const loan = await activeLoan(SAM, DANA, COPY_B);
		const given = await giving(loan);
		expect(given?.newCopyId).toBeTruthy();

		expect(await loanRow(loan)).toMatchObject({
			status: "completed",
			outcome: "given",
			closed_at: AT,
		});
		expect(await copyRow(COPY_B)).toMatchObject({ state: "retired" });
		const old = await copyRow(COPY_B);
		const fresh = await copyRow(given!.newCopyId);
		expect(fresh).toMatchObject({
			owner_id: SAM,
			holder_id: SAM,
			state: "shelved",
			lending: "paused",
			paused_until: AT + GIFT_PAUSE_DAYS * 86_400,
			pause_extensions: 0,
			given_from_loan: loan,
			edition_id: old!.edition_id,
			condition: "worn",
			photos: '["http://covers.test/a.jpg"]',
			details: '{"cover":"hard"}',
			quantity: 1,
			// The giver's choices stay with the giver.
			note: null,
			loan_days: null,
			relay_allowed: 0,
			give_away: 0,
		});
		const shares = await env.DB.prepare(
			"SELECT community_id FROM copy_shares WHERE copy_id = ?",
		)
			.bind(given!.newCopyId)
			.all<{ community_id: string }>();
		expect(shares.results).toEqual([{ community_id: FINCH }]);
		expect(await closedAt(loan)).toBe(AT);

		const events = await env.DB.prepare("SELECT kind, data FROM events").all<{
			kind: string;
			data: string;
		}>();
		const told = events.results.map((row) => ({
			kind: row.kind,
			...(JSON.parse(row.data) as Record<string, unknown>),
		}));
		expect(told).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					kind: "loan.closed",
					loanId: loan,
					outcome: "given",
				}),
				expect.objectContaining({ kind: "copy.retired", copyId: COPY_B }),
				expect.objectContaining({
					kind: "copy.listed",
					copyId: given!.newCopyId,
					ownerId: SAM,
				}),
			]),
		);
	});

	it("gives part of a quantity: the giver keeps the rest", async () => {
		await env.DB.prepare("UPDATE communities SET type = 'things' WHERE id = ?")
			.bind(FINCH)
			.run();
		const listed = await as(DANA).post("/v1/copies", {
			thing: { name: "Plant pots", quantity: 12 },
		});
		const copyId = listed.body.id as string;
		const asked = await as(SAM).post("/v1/loans", { copyId, quantity: 3 });
		expect(asked.status).toBe(201);
		const loan = asked.body.id as string;
		await as(DANA).post(`/v1/loans/${loan}/accept`);
		await as(DANA).post(`/v1/loans/${loan}/handed`);

		const given = await giving(loan);
		expect(await copyRow(copyId)).toMatchObject({
			quantity: 9,
			state: "shelved",
			lending: "lendable",
		});
		expect(await copyRow(given!.newCopyId)).toMatchObject({
			quantity: 3,
			owner_id: SAM,
		});
		// All nine left are free to ask for.
		expect(
			(await as(NOA).post("/v1/loans", { copyId, quantity: 9 })).status,
		).toBe(201);
	});

	it("gives once when called twice", async () => {
		const loan = await activeLoan(SAM, DANA, COPY_B);
		const [first, second] = await Promise.all([
			giving(loan),
			giving(loan, AT + 1),
		]);
		expect([first, second].filter(Boolean)).toHaveLength(1);
		expect(await giving(loan, AT + 2)).toBeNull();
		const made = await env.DB.prepare(
			"SELECT count(*) AS n FROM copies WHERE given_from_loan = ?",
		)
			.bind(loan)
			.first<{ n: number }>();
		expect(made?.n).toBe(1);
	});

	it("gives nothing on a loan that is not out", async () => {
		const requested = await as(SAM).post("/v1/loans", { copyId: COPY_B });
		expect(await giving(requested.body.id)).toBeNull();
		expect(await loanRow(requested.body.id)).toMatchObject({
			status: "requested",
		});
	});

	it("puts relay requests on the waiting list in their order", async () => {
		const loan = await activeLoan(SAM, DANA, COPY_A);
		const relay = await as(NOA).post("/v1/loans", { copyId: COPY_A });
		expect(relay.body.relay).toBe(true);
		await as(DANA).post(`/v1/loans/${relay.body.id}/accept`);
		// Someone who joined the queue after Noa asked stays behind her.
		const later = "01J0MEMBER000000000000ELI0";
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO members (id, email, display_name, locale, created_at)
				 VALUES (?, 'eli@example.com', 'Eli', 'en', 1)`,
			).bind(later),
			env.DB.prepare(
				`INSERT INTO memberships (member_id, community_id, role, status, joined_at)
				 VALUES (?, ?, 'member', 'active', 1)`,
			).bind(later, FINCH),
			env.DB.prepare(
				`INSERT INTO waitlist (id, work_id, community_id, member_id, created_at)
				 VALUES ('01J0WAIT00000000000000ELI0', ?, ?, ?, unixepoch() + 60)`,
			).bind(WORK, FINCH, later),
		]);
		const { requested_at } = (await loanRow(relay.body.id)) as {
			requested_at: number;
		};

		await giving(loan);

		expect(await loanRow(relay.body.id)).toMatchObject({
			status: "cancelled",
			outcome: "cancelled",
			closed_at: AT,
		});
		expect(await closedAt(relay.body.id)).toBe(AT);
		const queue = await env.DB.prepare(
			"SELECT member_id, created_at FROM waitlist WHERE work_id = ? AND community_id = ? ORDER BY created_at",
		)
			.bind(WORK, FINCH)
			.all<{ member_id: string; created_at: number }>();
		expect(queue.results).toEqual([
			{ member_id: NOA, created_at: requested_at },
			{ member_id: later, created_at: expect.any(Number) },
		]);
		expect(await someoneWaiting(env as never, WORK, FINCH, SAM)).toBe(2);
		// Nothing left arranged on the old copy.
		const open = await env.DB.prepare(
			`SELECT count(*) AS n FROM handoffs h JOIN loans l ON l.id = h.loan_id
			  WHERE l.copy_id = ? AND h.status IN ('proposed', 'agreed')`,
		)
			.bind(COPY_A)
			.first<{ n: number }>();
		expect(open?.n).toBe(0);
	});

	it("counts who is waiting, not the new owner", async () => {
		await env.DB.prepare(
			`INSERT INTO waitlist (id, work_id, community_id, member_id, created_at) VALUES
			 ('01J0WAIT0000000000000000N1', ?1, ?2, ?3, 1),
			 ('01J0WAIT0000000000000000S1', ?1, ?2, ?4, 2)`,
		)
			.bind(WORK, FINCH, NOA, SAM)
			.run();
		expect(await someoneWaiting(env as never, WORK, FINCH, SAM)).toBe(1);
		expect(await someoneWaiting(env as never, WORK, FINCH, NOA)).toBe(1);
		await env.DB.prepare("DELETE FROM waitlist WHERE member_id = ?")
			.bind(NOA)
			.run();
		expect(await someoneWaiting(env as never, WORK, FINCH, SAM)).toBe(0);
	});
});
