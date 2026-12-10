import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { as, COPY_A, COPY_B, DANA, NOA, SAM } from "../test/api.ts";
import { runReminders } from "./reminders.ts";
import { forget, vocabularyKey } from "./cache.ts";

const FINCH = "01J0COMMUNITY0000000FINCH";

const loanRow = (id: string) =>
	env.DB.prepare("SELECT * FROM loans WHERE id = ?")
		.bind(id)
		.first<Record<string, unknown>>();

const giveAway = (copy: string, on = 1) =>
	env.DB.prepare("UPDATE copies SET give_away = ? WHERE id = ?")
		.bind(on, copy)
		.run();

/** Sam asks for it and Dana says yes. */
const accepted = async (copy: string) => {
	const requested = await as(SAM).post("/v1/loans", { copyId: copy });
	expect(requested.status).toBe(201);
	const id = requested.body.id as string;
	await as(DANA).post(`/v1/loans/${id}/accept`);
	return id;
};

/** Sam asks for each; Dana accepts them in one go. */
const acceptedTogether = async (...copies: string[]) => {
	const ids: string[] = [];
	for (const copyId of copies)
		ids.push((await as(SAM).post("/v1/loans", { copyId })).body.id);
	const [first, ...also] = ids;
	await as(DANA).post(`/v1/loans/${first}/accept`, { also });
	return ids as [string, string];
};

const givenTo = (borrower: string, loan: string) =>
	env.DB.prepare(
		"SELECT * FROM copies WHERE given_from_loan = ? AND owner_id = ?",
	)
		.bind(loan, borrower)
		.first<Record<string, unknown>>();

afterEach(async () => {
	await giveAway(COPY_A, 0);
	await giveAway(COPY_B, 0);
});

describe("free to a good home", () => {
	it("the owner switches it on; the listing and detail show it; others may not", async () => {
		expect(
			(await as(DANA).patch(`/v1/copies/${COPY_B}`, { giveAway: true })).status,
		).toBeLessThan(300);
		expect((await as(DANA).get(`/v1/copies/${COPY_B}`)).body.giveAway).toBe(
			true,
		);
		const listed = async (id: string) =>
			(await as(SAM).get("/v1/browse")).body.results
				.flatMap((entry: { copies: { id: string }[] }) => entry.copies)
				.find((copy: { id: string }) => copy.id === id);
		expect((await listed(COPY_B)).giveAway).toBe(true);
		expect((await listed(COPY_A)).giveAway).toBe(false);
		// Not theirs to edit.
		expect(
			(await as(SAM).patch(`/v1/copies/${COPY_B}`, { giveAway: false })).status,
		).toBe(404);
	});

	it("handed by the borrower alone, the loan closes as given with no due date", async () => {
		await giveAway(COPY_B);
		const id = await accepted(COPY_B);
		expect(await loanRow(id)).toMatchObject({ give: 1 });
		expect((await as(SAM).post(`/v1/loans/${id}/handed`)).status).toBe(204);
		expect(await loanRow(id)).toMatchObject({
			status: "completed",
			outcome: "given",
			due_at: null,
		});
		expect(await givenTo(SAM, id)).toMatchObject({ lending: "paused" });
		expect(
			await env.DB.prepare("SELECT state FROM copies WHERE id = ?")
				.bind(COPY_B)
				.first(),
		).toEqual({ state: "retired" });
	});

	it("handed with the handoff code closes as given too", async () => {
		await giveAway(COPY_B);
		const id = await accepted(COPY_B);
		await as(SAM).post(`/v1/loans/${id}/handoff/propose`, {
			day: "2099-01-01",
			period: "evening",
		});
		await as(DANA).post(`/v1/loans/${id}/handoff/confirm`);
		const { code } = (await as(DANA).get(`/v1/loans/${id}/handoff`)).body
			.handoff;
		expect(
			(await as(SAM).post(`/v1/loans/${id}/handoff/complete`, { code })).status,
		).toBe(204);
		expect(await loanRow(id)).toMatchObject({
			status: "completed",
			outcome: "given",
			due_at: null,
		});
		expect(await givenTo(SAM, id)).toBeTruthy();
	});

	it("an ordinary loan is untouched by all this", async () => {
		const id = await accepted(COPY_B);
		await as(SAM).post(`/v1/loans/${id}/handed`);
		expect(await loanRow(id)).toMatchObject({ status: "active", give: 0 });
	});

	it("a loan is decided at the request: switching off later does not undo it", async () => {
		await giveAway(COPY_B);
		const id = await accepted(COPY_B);
		await giveAway(COPY_B, 0);
		await as(SAM).post(`/v1/loans/${id}/handed`);
		expect(await loanRow(id)).toMatchObject({ outcome: "given" });
	});

	it("a gift cannot be extended", async () => {
		await giveAway(COPY_B);
		const id = await accepted(COPY_B);
		await env.DB.prepare(
			"UPDATE loans SET status = 'active', started_at = 1, due_at = 99999999999 WHERE id = ?",
		)
			.bind(id)
			.run();
		expect(
			(await as(SAM).post(`/v1/loans/${id}/extend`, { days: 7 })).status,
		).toBe(409);
	});

	it("a relay on a give-away copy is refused", async () => {
		await env.DB.prepare("UPDATE copies SET relay_allowed = 1 WHERE id = ?")
			.bind(COPY_A)
			.run();
		const first = (await as(SAM).post("/v1/loans", { copyId: COPY_A })).body.id;
		await as(DANA).post(`/v1/loans/${first}/accept`);
		await as(DANA).post(`/v1/loans/${first}/handed`);
		await giveAway(COPY_A);
		const relay = await as(NOA).post("/v1/loans", { copyId: COPY_A });
		expect(relay.status).toBe(422);
	});
});

describe("passing it on", () => {
	it("is not offered for something given away: there is no one to pass it on", async () => {
		const work = (await as(DANA).get(`/v1/copies/${COPY_A}`)).body.work
			.id as string;
		const id = await accepted(COPY_A);
		await as(DANA).post(`/v1/loans/${id}/handed`);
		const relayable = async () =>
			(await as(NOA).get(`/v1/works/${work}`)).body.copies.find(
				(copy: { id: string }) => copy.id === COPY_A,
			).relayable;
		expect(await relayable()).toBe(true);
		await giveAway(COPY_A);
		expect(await relayable()).toBe(false);
		await as(SAM).post(`/v1/loans/${id}/returned`);
		await as(DANA).post(`/v1/loans/${id}/returned`);
	});
});

describe("a gift whose transfer did not finish", () => {
	it("is finished by the daily pass", async () => {
		await giveAway(COPY_B);
		const id = await accepted(COPY_B);
		// As if give() had failed after the hand-over: active, no due date.
		await env.DB.prepare(
			"UPDATE loans SET status = 'active', started_at = unixepoch(), due_at = NULL WHERE id = ?",
		)
			.bind(id)
			.run();
		await runReminders(env);
		expect(await loanRow(id)).toMatchObject({ outcome: "given" });
		expect(await givenTo(SAM, id)).toBeTruthy();
	});
});

describe("handed over together with an ordinary loan", () => {
	const DAY = 86_400;
	const lend = async (days: number, other: number) => {
		await env.DB.prepare("UPDATE copies SET loan_days = ? WHERE id = ?")
			.bind(days, COPY_A)
			.run();
		await env.DB.prepare("UPDATE copies SET loan_days = ? WHERE id = ?")
			.bind(other, COPY_B)
			.run();
	};
	afterEach(async () => {
		await env.DB.prepare(
			"UPDATE copies SET loan_days = NULL WHERE id IN (?, ?)",
		)
			.bind(COPY_A, COPY_B)
			.run();
	});

	it("/handed with also: the ordinary loan keeps its own length", async () => {
		await lend(7, 90);
		await giveAway(COPY_B);
		const [ordinary, gift] = await acceptedTogether(COPY_A, COPY_B);
		expect(
			(await as(DANA).post(`/v1/loans/${ordinary}/handed`, { also: [gift] }))
				.status,
		).toBe(204);
		const row = await loanRow(ordinary);
		expect((row?.due_at as number) - (row?.started_at as number)).toBe(7 * DAY);
		expect(await loanRow(gift)).toMatchObject({ outcome: "given" });
	});

	it("the code: the ordinary loan keeps its own length", async () => {
		await lend(7, 90);
		await giveAway(COPY_B);
		const [ordinary, gift] = await acceptedTogether(COPY_A, COPY_B);
		await as(SAM).post(`/v1/loans/${ordinary}/handoff/propose`, {
			day: "2099-01-01",
			period: "evening",
		});
		await as(DANA).post(`/v1/loans/${ordinary}/handoff/confirm`);
		const { code } = (await as(DANA).get(`/v1/loans/${ordinary}/handoff`)).body
			.handoff;
		expect(
			(await as(SAM).post(`/v1/loans/${ordinary}/handoff/complete`, { code }))
				.status,
		).toBe(204);
		const row = await loanRow(ordinary);
		expect((row?.due_at as number) - (row?.started_at as number)).toBe(7 * DAY);
		expect(await loanRow(gift)).toMatchObject({ outcome: "given" });
	});
});

describe("an offer they can keep", () => {
	beforeEach(async () => {
		await env.DB.prepare("UPDATE communities SET type = 'things' WHERE id = ?")
			.bind(FINCH)
			.run();
		await forget(env, vocabularyKey(FINCH));
		await env.DB.prepare("UPDATE members SET meeting_place = NULL").run();
	});
	afterEach(async () => {
		await env.DB.prepare("UPDATE communities SET type = 'books' WHERE id = ?")
			.bind(FINCH)
			.run();
		await forget(env, vocabularyKey(FINCH));
	});

	it("becomes a give loan that closes as given when handed", async () => {
		const asked = await as(SAM).post("/v1/asks", {
			what: "Saw",
			by: "today",
			days: 1,
		});
		const offered = await as(DANA).post(`/v1/asks/${asked.body.id}/offers`, {
			name: "Hand saw",
			come: "now",
			time: "18:00",
			meetingPlace: "12 Elm Road",
			give: true,
		});
		expect(offered.status).toBe(201);
		expect(
			await env.DB.prepare("SELECT give FROM ask_offers WHERE id = ?")
				.bind(offered.body.id)
				.first(),
		).toEqual({ give: 1 });
		const taken = await as(SAM).post(
			`/v1/asks/${asked.body.id}/offers/${offered.body.id}/take`,
		);
		const id = taken.body.loanId as string;
		expect(await loanRow(id)).toMatchObject({ give: 1 });
		expect((await as(SAM).post(`/v1/loans/${id}/handed`)).status).toBe(204);
		expect(await loanRow(id)).toMatchObject({ outcome: "given" });
		expect(await givenTo(SAM, id)).toBeTruthy();
	});

	it("says so to the asker and to the one offering", async () => {
		const asked = await as(SAM).post("/v1/asks", {
			what: "Ladder",
			by: "today",
			days: 1,
		});
		const offered = await as(DANA).post(`/v1/asks/${asked.body.id}/offers`, {
			name: "Step ladder",
			come: "now",
			time: "18:00",
			meetingPlace: "12 Elm Road",
			give: true,
		});
		const mine = await as(SAM).get("/v1/me/asks");
		const ask = mine.body.asks.find(
			(one: { id: string }) => one.id === asked.body.id,
		);
		expect(ask.offers[0]).toMatchObject({ id: offered.body.id, give: true });
		const theirs = await as(DANA).get(`/v1/asks/${asked.body.id}`);
		expect(theirs.body.myOffer).toMatchObject({ give: true });
	});
});
