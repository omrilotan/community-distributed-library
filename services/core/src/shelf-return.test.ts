import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { activeLoan, as, COPY_B, DANA, NOA, SAM, WORK } from "../test/api.ts";
import { runReminders } from "./reminders.ts";

const DAY = 86_400;
const FINCH = "01J0COMMUNITY0000000FINCH";

/** SAM is given COPY_B: the new copy, paused for a month. */
async function given(): Promise<string> {
	const loan = await activeLoan(SAM, DANA, COPY_B);
	await as(SAM).post(`/v1/loans/${loan}/give`);
	const answered = await as(DANA).post(`/v1/loans/${loan}/give/answer`, {
		yes: true,
	});
	return answered.body.newCopyId as string;
}

const row = (id: string) =>
	env.DB.prepare(
		"SELECT lending, paused_until, pause_extensions FROM copies WHERE id = ?",
	)
		.bind(id)
		.first<{
			lending: string;
			paused_until: number | null;
			pause_extensions: number;
		}>();
const pauseAt = (id: string, at: number) =>
	env.DB.prepare("UPDATE copies SET paused_until = ? WHERE id = ?")
		.bind(at, id)
		.run();
const now = () => Math.floor(Date.now() / 1000);
const sent = async () =>
	(
		await (
			env.NOTIFY as unknown as {
				sentMessages(): Promise<{ kind: string; stage?: string; to: string }[]>;
			}
		).sentMessages()
	).filter((message) => message.kind === "shelf_return");
const wait = (member: string) =>
	env.DB.prepare(
		"INSERT INTO waitlist (id, work_id, community_id, member_id, created_at) VALUES (?, ?, ?, ?, 1)",
	)
		.bind(`W${member.slice(-6)}`, WORK, FINCH, member)
		.run();

describe("a given item goes back on the shelf", () => {
	it("the copy shows its history and date", async () => {
		const id = await given();
		const copy = (await as(SAM).get(`/v1/copies/${id}`)).body;
		expect(copy.pausedUntil).toBeGreaterThan(now() + 29 * DAY);
		expect(copy.pauseExtensions).toBe(0);
		expect(copy.givenFrom).toMatchObject({ giverName: expect.any(String) });
		expect(copy.someoneWaiting).toBe(false);
	});

	it("tells the owner once, a week before", async () => {
		const id = await given();
		await pauseAt(id, now() + 6 * DAY + 3600);
		const before = (await sent()).length;
		await runReminders(env);
		const told = (await sent()).slice(before);
		expect(told).toEqual([
			{
				kind: "shelf_return",
				stage: "soon",
				to: "sam@example.com",
				...told[0],
			},
		]);
		// The same pass again, and the next day's, say nothing more.
		await runReminders(env);
		await pauseAt(id, now() + 5 * DAY + 3600);
		await runReminders(env);
		expect((await sent()).length).toBe(before + 1);
		const news = await env.DB.prepare(
			"SELECT detail FROM notices WHERE member_id = ? AND kind = 'shelf_return'",
		)
			.bind(SAM)
			.all();
		expect(news.results).toEqual([{ detail: "soon" }]);
	});

	it("puts it back on the shelf when the date passes, and offers it to the queue", async () => {
		const id = await given();
		await wait(NOA);
		await pauseAt(id, now() - 10);
		const before = (await sent()).length;
		await runReminders(env);
		expect(await row(id)).toMatchObject({
			lending: "lendable",
			paused_until: null,
		});
		expect((await sent()).slice(before).map((m) => m.stage)).toEqual(["back"]);
		const offered = await env.DB.prepare(
			"SELECT offered_copy_id FROM waitlist WHERE member_id = ?",
		)
			.bind(NOA)
			.first();
		expect(offered).toEqual({ offered_copy_id: id });
		await runReminders(env);
		expect((await sent()).length).toBe(before + 1);
	});

	it("never unpauses a copy paused by hand", async () => {
		const id = await given();
		await env.DB.prepare("UPDATE copies SET paused_until = NULL WHERE id = ?")
			.bind(id)
			.run();
		await runReminders(env);
		expect((await row(id))?.lending).toBe("paused");
	});
});

describe("pushing the date back", () => {
	it("by the library's loan length, twice, then no more", async () => {
		const id = await given();
		const start = (await row(id))!.paused_until!;
		const days = (await env.DB.prepare(
			"SELECT loan_days FROM communities WHERE id = ?",
		)
			.bind(FINCH)
			.first<{ loan_days: number }>())!.loan_days;
		expect((await as(SAM).post(`/v1/copies/${id}/pause/extend`)).status).toBe(
			204,
		);
		expect((await as(SAM).post(`/v1/copies/${id}/pause/extend`)).status).toBe(
			204,
		);
		expect((await row(id))!.paused_until).toBe(start + 2 * days * DAY);
		expect((await as(SAM).post(`/v1/copies/${id}/pause/extend`)).status).toBe(
			409,
		);
		expect((await row(id))!.pause_extensions).toBe(2);
	});

	it("only its owner, and only while a date is set", async () => {
		const id = await given();
		expect((await as(DANA).post(`/v1/copies/${id}/pause/extend`)).status).toBe(
			404,
		);
		await env.DB.prepare("UPDATE copies SET paused_until = NULL WHERE id = ?")
			.bind(id)
			.run();
		expect((await as(SAM).post(`/v1/copies/${id}/pause/extend`)).status).toBe(
			409,
		);
	});

	it("a new date is told again, a week before it", async () => {
		const id = await given();
		await pauseAt(id, now() + 6 * DAY + 3600);
		await runReminders(env);
		const told = (await sent()).length;
		await as(SAM).post(`/v1/copies/${id}/pause/extend`);
		await env.DB.prepare("UPDATE notices SET created_at = created_at - ?")
			.bind(10 * DAY)
			.run();
		const moved = (await row(id))!.paused_until!;
		await pauseAt(id, now() + 6 * DAY + 3600);
		expect(moved).toBeGreaterThan(now() + 7 * DAY);
		await runReminders(env);
		expect((await sent()).length).toBe(told + 1);
	});
});

describe("keeping it to myself", () => {
	it("is refused while someone waits, for reference and for removal", async () => {
		const id = await given();
		await wait(NOA);
		const patched = await as(SAM).patch(`/v1/copies/${id}`, {
			lending: "reference",
		});
		expect(patched.status).toBe(409);
		expect(patched.body.title).toBe("Someone is waiting");
		expect((await as(SAM).del(`/v1/copies/${id}`)).status).toBe(409);
		expect((await as(SAM).get(`/v1/copies/${id}`)).body.someoneWaiting).toBe(
			true,
		);
		await env.DB.prepare("DELETE FROM waitlist WHERE member_id = ?")
			.bind(NOA)
			.run();
		expect(
			(await as(SAM).patch(`/v1/copies/${id}`, { lending: "reference" }))
				.status,
		).toBe(204);
		expect(await row(id)).toMatchObject({
			lending: "reference",
			paused_until: null,
		});
	});

	it("an open relay request counts as waiting", async () => {
		const id = await given();
		await env.DB.prepare(
			`INSERT INTO loans (id, copy_id, borrower_id, lender_id, community_id, status, requested_at, relay_from)
			 VALUES ('RELAY1', '01J0KPYA00000000000000000A', ?, ?, ?, 'requested', 1, ?)`,
		)
			.bind(NOA, DANA, FINCH, DANA)
			.run();
		expect((await as(SAM).del(`/v1/copies/${id}`)).status).toBe(409);
	});

	it("does not block a copy paused by hand", async () => {
		const id = await given();
		await wait(NOA);
		await env.DB.prepare("UPDATE copies SET paused_until = NULL WHERE id = ?")
			.bind(id)
			.run();
		expect(
			(await as(SAM).patch(`/v1/copies/${id}`, { lending: "reference" }))
				.status,
		).toBe(204);
	});

	it("lend it now clears the date and offers it", async () => {
		const id = await given();
		await wait(NOA);
		expect(
			(await as(SAM).patch(`/v1/copies/${id}`, { lending: "lendable" })).status,
		).toBe(204);
		expect(await row(id)).toMatchObject({
			lending: "lendable",
			paused_until: null,
			pause_extensions: 0,
		});
		const offered = await env.DB.prepare(
			"SELECT offered_copy_id FROM waitlist WHERE member_id = ?",
		)
			.bind(NOA)
			.first();
		expect(offered).toEqual({ offered_copy_id: id });
	});
});
