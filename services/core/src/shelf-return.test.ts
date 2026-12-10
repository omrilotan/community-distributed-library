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

/** Another gift-paused copy of the same title for the same owner. */
async function twin(id: string): Promise<string> {
	const twinId = `${id.slice(0, -4)}TWIN`;
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO copies (id, edition_id, owner_id, state, holder_id, condition, lending, relay_allowed,
			                     quantity, created_at, paused_until, pause_extensions)
			 SELECT ?1, edition_id, owner_id, state, holder_id, condition, lending, 0, 1, created_at, paused_until, 0
			   FROM copies WHERE id = ?2`,
		).bind(twinId, id),
		env.DB.prepare(
			"INSERT INTO copy_shares (copy_id, community_id) SELECT ?1, community_id FROM copy_shares WHERE copy_id = ?2",
		).bind(twinId, id),
	]);
	return twinId;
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
				sentMessages(): Promise<
					{ kind: string; stage?: string; to: string; waiting?: boolean }[]
				>;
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
	for (const waiting of [false, true])
		it(`the week's notice says whether others wait (${waiting})`, async () => {
			const mail = async (waiting: boolean) => {
				const id = await given();
				if (waiting) await wait(NOA);
				await pauseAt(id, now() + 6 * DAY + 3600);
				const before = (await sent()).length;
				await runReminders(env);
				return (await sent()).slice(before)[0];
			};
			expect(await mail(waiting)).toMatchObject({ waiting });
		});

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

	it("a new date is told again, even with a library loan length of 2 days", async () => {
		await env.DB.prepare("UPDATE communities SET loan_days = 2 WHERE id = ?")
			.bind(FINCH)
			.run();
		const id = await given();
		await pauseAt(id, now() + 6 * DAY + 3600);
		await runReminders(env);
		const told = (await sent()).length;
		await as(SAM).post(`/v1/copies/${id}/pause/extend`);
		await runReminders(env);
		// Pushed out of the week by two days' worth? Not yet: no second notice.
		expect((await sent()).length).toBe(told);
		// The new date comes within the week.
		await env.DB.prepare(
			"UPDATE copies SET paused_until = ?, shelf_notice_at = ? WHERE id = ?",
		)
			.bind(now() + 3 * DAY, now() - 5 * DAY, id)
			.run();
		await runReminders(env);
		expect((await sent()).length).toBe(told + 1);
		await runReminders(env);
		expect((await sent()).length).toBe(told + 1);
	});

	it("catches up a missed window, once", async () => {
		const id = await given();
		await pauseAt(id, now() + 3 * DAY);
		const before = (await sent()).length;
		await runReminders(env);
		await runReminders(env);
		expect((await sent()).length).toBe(before + 1);
	});

	it("two copies of one title for one owner are each told", async () => {
		const one = await given();
		const two = await twin(one);
		await pauseAt(one, now() + 3 * DAY);
		await pauseAt(two, now() + 4 * DAY);
		const before = (await sent()).length;
		await runReminders(env);
		expect((await sent()).length).toBe(before + 2);
	});

	it("an owner who left hears nothing, and the copy still goes back", async () => {
		const id = await given();
		await pauseAt(id, now() - 10);
		await env.DB.prepare(
			"UPDATE memberships SET status = 'suspended' WHERE member_id = ? AND community_id = ?",
		)
			.bind(SAM, FINCH)
			.run();
		const before = (await sent()).length;
		await runReminders(env);
		expect((await sent()).length).toBe(before);
		expect((await row(id))?.lending).toBe("lendable");
		const other = await twin(id);
		await pauseAt(other, now() + 3 * DAY);
		await runReminders(env);
		expect((await sent()).length).toBe(before);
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

	it("lets an unchanged lending through, so a note can be edited", async () => {
		const id = await given();
		await wait(NOA);
		expect(
			(
				await as(SAM).patch(`/v1/copies/${id}`, {
					lending: "paused",
					note: "x",
				})
			).status,
		).toBe(204);
		expect((await as(SAM).get(`/v1/copies/${id}`)).body.note).toBe("x");
		expect(
			(await as(SAM).patch(`/v1/copies/${id}`, { lending: "reference" }))
				.status,
		).toBe(409);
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
