import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { as, activeLoan, COPY_A, COPY_B, DANA, NOA, SAM } from "../test/api.ts";

/** Sam asks Dana; the two agree a time, then the day is moved to `day`. */
async function agreed(day: string, period = "evening", copy = COPY_B) {
	const id = (await as(SAM).post("/v1/loans", { copyId: copy })).body.id;
	await as(DANA).post(`/v1/loans/${id}/accept`);
	await as(SAM).post(`/v1/loans/${id}/handoff/propose`, {
		day: "2099-01-01",
		period,
	});
	await as(DANA).post(`/v1/loans/${id}/handoff/confirm`);
	await env.DB.prepare("UPDATE handoffs SET day = ? WHERE loan_id = ?")
		.bind(day, id)
		.run();
	return id as string;
}

const status = async (id: string) =>
	(await env.DB.prepare("SELECT status FROM handoffs WHERE loan_id = ?")
		.bind(id)
		.first<{ status: string }>())!.status;

const filed = async (id: string) =>
	(
		await env.DB.prepare(
			"SELECT kind, reporter_id, subject_member, status, body FROM reports WHERE loan_id = ?",
		)
			.bind(id)
			.all()
	).results;

describe("they didn't come", () => {
	it("is refused before the slot has ended", async () => {
		const id = await agreed("2099-01-01");
		const answer = await as(SAM).post(`/v1/loans/${id}/handoff/missed`);
		expect(answer.status).toBe(409);
		expect(await status(id)).toBe("agreed");
		expect(await filed(id)).toEqual([]);
	});

	it("files a no-show against the other side and cancels the handoff", async () => {
		const id = await agreed("2020-01-01");
		const answer = await as(SAM).post(`/v1/loans/${id}/handoff/missed`);
		expect(answer.status).toBe(204);
		expect(await filed(id)).toEqual([
			{
				kind: "no_show",
				reporter_id: SAM,
				subject_member: DANA,
				status: "open",
				body: null,
			},
		]);
		expect(await status(id)).toBe("cancelled");
	});

	it("works from the lender's side too", async () => {
		const id = await agreed("2020-01-01", "morning");
		expect((await as(DANA).post(`/v1/loans/${id}/handoff/missed`)).status).toBe(
			204,
		);
		expect(await filed(id)).toMatchObject([
			{ reporter_id: DANA, subject_member: SAM },
		]);
	});

	it("a second tap files nothing more", async () => {
		const id = await agreed("2020-01-01");
		await as(SAM).post(`/v1/loans/${id}/handoff/missed`);
		expect((await as(SAM).post(`/v1/loans/${id}/handoff/missed`)).status).toBe(
			404,
		);
		expect(await filed(id)).toHaveLength(1);
	});

	it("is not for a bystander", async () => {
		const id = await agreed("2020-01-01");
		expect((await as(NOA).post(`/v1/loans/${id}/handoff/missed`)).status).toBe(
			404,
		);
		expect(await status(id)).toBe("agreed");
		expect(await filed(id)).toEqual([]);
	});

	it("on a relay is about the holder, and not for the owner", async () => {
		await activeLoan(SAM, DANA, COPY_A);
		const relay = (await as(NOA).post("/v1/loans", { copyId: COPY_A })).body.id;
		await as(DANA).post(`/v1/loans/${relay}/accept`);
		await as(NOA).post(`/v1/loans/${relay}/handoff/propose`, {
			day: "2099-01-01",
			period: "evening",
		});
		await as(SAM).post(`/v1/loans/${relay}/handoff/confirm`);
		await env.DB.prepare("UPDATE handoffs SET day = '2020-01-01'").run();
		expect(
			(await as(DANA).post(`/v1/loans/${relay}/handoff/missed`)).status,
		).toBe(403);
		expect(
			(await as(NOA).post(`/v1/loans/${relay}/handoff/missed`)).status,
		).toBe(204);
		expect(await filed(relay)).toMatchObject([
			{ reporter_id: NOA, subject_member: SAM },
		]);
	});

	it("is offered to the two who meet once the slot has ended", async () => {
		const id = await agreed("2020-01-01");
		const seen = async (who: string, loan: string) => {
			const loans = (await as(who).get("/v1/me/loans")).body;
			return [...loans.borrowing, ...loans.lending, ...loans.relaying].find(
				(one: { id: string }) => one.id === loan,
			)?.meeting;
		};
		const view = (who: string) => seen(who, id);
		expect(await view(SAM)).toMatchObject({ agreed: true, missable: true });
		expect(await view(DANA)).toMatchObject({ missable: true });
		const early = await agreed("2099-01-01", "evening", COPY_A);
		expect(await seen(SAM, early)).toMatchObject({ missable: false });
	});

	it("calls off every loan that met at the same time, with one report", async () => {
		const ids = [
			(await as(SAM).post("/v1/loans", { copyId: COPY_A })).body.id,
			(await as(SAM).post("/v1/loans", { copyId: COPY_B })).body.id,
		];
		await as(DANA).post(`/v1/loans/${ids[0]}/accept`, { also: [ids[1]] });
		await as(SAM).post(`/v1/loans/${ids[0]}/handoff/propose`, {
			day: "2099-01-01",
			period: "evening",
		});
		await as(DANA).post(`/v1/loans/${ids[0]}/handoff/confirm`);
		await env.DB.prepare("UPDATE handoffs SET day = '2020-01-01'").run();
		const missable = async (loan: string) => {
			const loans = (await as(SAM).get("/v1/me/loans")).body;
			return [...loans.borrowing, ...loans.lending, ...loans.relaying].find(
				(one: { id: string }) => one.id === loan,
			)?.meeting?.missable;
		};
		expect(await missable(ids[1])).toBe(true);

		expect(
			(await as(SAM).post(`/v1/loans/${ids[0]}/handoff/missed`)).status,
		).toBe(204);
		expect(await status(ids[0])).toBe("cancelled");
		expect(await status(ids[1])).toBe("cancelled");
		expect(await filed(ids[0])).toHaveLength(1);
		expect(await missable(ids[0])).toBeFalsy();
		expect(await missable(ids[1])).toBeFalsy();
		expect(
			(await as(SAM).post(`/v1/loans/${ids[1]}/handoff/missed`)).status,
		).toBe(404);
		expect(await filed(ids[1])).toEqual([]);
	});

	it("tells the moderators once", async () => {
		const notices = async () =>
			(
				await (
					env.NOTIFY as unknown as {
						sentMessages(): Promise<{ kind: string; to: string }[]>;
					}
				).sentMessages()
			).filter((message) => message.kind === "report");
		const before = (await notices()).length;
		const id = await agreed("2020-01-01");
		await as(SAM).post(`/v1/loans/${id}/handoff/missed`);
		expect((await notices()).slice(before)).toEqual([
			expect.objectContaining({ to: "dana@example.com" }),
		]);
	});
});
