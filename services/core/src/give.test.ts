import { env } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { activeLoan, as, COPY_B, DANA, NOA, SAM, WORK } from "../test/api.ts";

const FINCH = "01J0COMMUNITY0000000FINCH";

const loanRow = (id: string) =>
	env.DB.prepare("SELECT * FROM loans WHERE id = ?")
		.bind(id)
		.first<Record<string, unknown>>();

const borrowing = async (who: string, id: string) =>
	(await as(who).get("/v1/me/loans")).body.borrowing.find(
		(loan: { id: string }) => loan.id === id,
	);
const lending = async (who: string, id: string) =>
	(await as(who).get("/v1/me/loans")).body.lending.find(
		(loan: { id: string }) => loan.id === id,
	);

const setStatus = (member: string, status: "active" | "suspended") =>
	env.DB.prepare(
		"UPDATE memberships SET status = ? WHERE member_id = ? AND community_id = ?",
	)
		.bind(status, member, FINCH)
		.run();

const sentMessages = async () =>
	(
		env.NOTIFY as unknown as {
			sentMessages(): Promise<Record<string, unknown>[]>;
		}
	).sentMessages();

afterEach(async () => {
	await setStatus(DANA, "active");
	await setStatus(SAM, "active");
	await env.DB.prepare("DELETE FROM waitlist WHERE member_id = ?")
		.bind(NOA)
		.run();
});

describe("keeping it during a loan", () => {
	it("the borrower asks, the lender says yes: the loan is given", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		const asked = await as(SAM).post(`/v1/loans/${id}/give`, {
			note: "I love it",
		});
		expect(asked.status).toBe(204);
		for (const seen of [await borrowing(SAM, id), await lending(DANA, id)]) {
			expect(seen.giveProposal).toMatchObject({
				by: "borrower",
				note: "I love it",
			});
		}

		const answered = await as(DANA).post(`/v1/loans/${id}/give/answer`, {
			yes: true,
		});
		expect(answered.status).toBe(200);
		expect(answered.body.newCopyId).toBeTruthy();
		const row = await loanRow(id);
		expect(row).toMatchObject({
			status: "completed",
			outcome: "given",
			give_proposed_by: null,
			give_proposed_at: null,
			give_note: null,
		});
		const copy = await env.DB.prepare(
			"SELECT owner_id, given_from_loan FROM copies WHERE id = ?",
		)
			.bind(answered.body.newCopyId)
			.first();
		expect(copy).toEqual({ owner_id: SAM, given_from_loan: id });
		expect((await borrowing(SAM, id)).outcome).toBe("given");
	});

	it("the lender offers, the borrower accepts", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		expect((await as(DANA).post(`/v1/loans/${id}/give`)).status).toBe(204);
		expect((await borrowing(SAM, id)).giveProposal.by).toBe("lender");
		const answered = await as(SAM).post(`/v1/loans/${id}/give/answer`, {
			yes: true,
		});
		expect(answered.status).toBe(200);
		expect((await loanRow(id))?.outcome).toBe("given");
	});

	it("a no clears the proposal and the loan goes on", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		await as(SAM).post(`/v1/loans/${id}/give`);
		const answered = await as(DANA).post(`/v1/loans/${id}/give/answer`, {
			yes: false,
		});
		expect(answered.status).toBe(204);
		expect(await loanRow(id)).toMatchObject({
			status: "active",
			give_proposed_by: null,
		});
		expect((await borrowing(SAM, id)).giveProposal).toBeNull();
		// It can be asked again.
		expect((await as(SAM).post(`/v1/loans/${id}/give`)).status).toBe(204);
	});

	it("one proposal at a time, and only on an active loan", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		await as(SAM).post(`/v1/loans/${id}/give`);
		expect((await as(SAM).post(`/v1/loans/${id}/give`)).status).toBe(409);
		expect((await as(DANA).post(`/v1/loans/${id}/give`)).status).toBe(409);
		await as(SAM).post(`/v1/loans/${id}/give/withdraw`);
		await as(DANA).post(`/v1/loans/${id}/returned`);
		expect((await as(SAM).post(`/v1/loans/${id}/give`)).status).toBe(409);
	});

	it("not on a give-away loan", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		await env.DB.prepare("UPDATE loans SET give = 1 WHERE id = ?")
			.bind(id)
			.run();
		expect((await as(SAM).post(`/v1/loans/${id}/give`)).status).toBe(409);
		expect((await borrowing(SAM, id)).give).toBe(true);
	});

	it("only the proposer withdraws; the proposer cannot answer their own", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		await as(SAM).post(`/v1/loans/${id}/give`);
		expect(
			(await as(SAM).post(`/v1/loans/${id}/give/answer`, { yes: true })).status,
		).toBe(409);
		expect((await as(DANA).post(`/v1/loans/${id}/give/withdraw`)).status).toBe(
			404,
		);
		expect((await loanRow(id))?.give_proposed_by).toBe(SAM);
		expect((await as(SAM).post(`/v1/loans/${id}/give/withdraw`)).status).toBe(
			204,
		);
		expect((await loanRow(id))?.give_proposed_by).toBeNull();
		// Nothing to answer now.
		expect(
			(await as(DANA).post(`/v1/loans/${id}/give/answer`, { yes: true }))
				.status,
		).toBe(409);
	});

	it("two answers at once settle on one outcome", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		await as(SAM).post(`/v1/loans/${id}/give`);
		const [a, b] = await Promise.all([
			as(DANA).post(`/v1/loans/${id}/give/answer`, { yes: true }),
			as(DANA).post(`/v1/loans/${id}/give/answer`, { yes: true }),
		]);
		expect([a.status, b.status].sort()).toEqual([200, 409]);
		const copies = await env.DB.prepare(
			"SELECT count(*) AS n FROM copies WHERE given_from_loan = ?",
		)
			.bind(id)
			.first<{ n: number }>();
		expect(copies?.n).toBe(1);
	});

	it("a suspended party gets the suspended problem", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		await as(SAM).post(`/v1/loans/${id}/give`);
		await setStatus(SAM, "suspended");
		const answered = await as(DANA).post(`/v1/loans/${id}/give/answer`, {
			yes: true,
		});
		expect(answered.status).toBe(409);
		expect(answered.body.title).toBe("Member suspended");
		expect((await loanRow(id))?.status).toBe("active");
		await setStatus(SAM, "active");
		await as(SAM).post(`/v1/loans/${id}/give/withdraw`);
		await setStatus(DANA, "suspended");
		const asked = await as(SAM).post(`/v1/loans/${id}/give`);
		expect(asked.status).toBe(409);
		expect(asked.body.title).toBe("Member suspended");
	});

	it("shows how many wait, to both sides", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		expect((await borrowing(SAM, id)).giveWaiting).toBe(0);
		await env.DB.prepare(
			`INSERT INTO waitlist (id, work_id, community_id, member_id, created_at)
			 VALUES ('01J0WAITNOA0000000000000A', ?, ?, ?, 1)`,
		)
			.bind(WORK, FINCH, NOA)
			.run();
		expect((await borrowing(SAM, id)).giveWaiting).toBe(1);
		expect((await lending(DANA, id)).giveWaiting).toBe(1);
	});

	it("tells the other side and adds to the news", async () => {
		const id = await activeLoan(SAM, DANA, COPY_B);
		await as(SAM).post(`/v1/loans/${id}/give`, { note: "please" });
		const news = (await as(DANA).get("/v1/me/news")).body.news;
		const item = news.find((n: { kind: string }) => n.kind === "loan_give");
		expect(item).toMatchObject({ detail: "proposed", loanId: id });
		await as(DANA).post(`/v1/loans/${id}/give/answer`, { yes: false });
		const back = (await as(SAM).get("/v1/me/news")).body.news;
		expect(
			back.find((n: { kind: string }) => n.kind === "loan_give"),
		).toMatchObject({ detail: "declined", loanId: id });
	});

	for (const waiting of [false, true])
		it(`tells the new owner whether others wait, when it is agreed (${waiting})`, async () => {
			const agreed = async (waiting: boolean) => {
				const id = await activeLoan(SAM, DANA, COPY_B);
				if (waiting)
					await env.DB.prepare(
						`INSERT INTO waitlist (id, work_id, community_id, member_id, created_at)
					 VALUES ('01J0WAITNOA0000000000000B', ?, ?, ?, 1)`,
					)
						.bind(WORK, FINCH, NOA)
						.run();
				const before = (await sentMessages()).length;
				await as(SAM).post(`/v1/loans/${id}/give`);
				await as(DANA).post(`/v1/loans/${id}/give/answer`, { yes: true });
				return (await sentMessages())
					.slice(before)
					.find((m) => m.kind === "loan_give" && m.stage === "agreed");
			};
			expect(await agreed(waiting)).toMatchObject({ waiting });
		});
});
