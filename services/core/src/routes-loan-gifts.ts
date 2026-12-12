import { Hono, type Context } from "hono";
import { AnswerGive, ProposeGive, problem, log } from "@cdl/contracts";
import type { Env } from "./env.ts";
import { tell } from "./notify.ts";
import { viewerWith } from "./auth.ts";
import { now } from "./ids.ts";
import { denied, json } from "./problem.ts";
import { give, someoneWaiting } from "./gifts.ts";
import {
	counterpart,
	movedOn,
	participants,
	suspendedProblem,
	type Party,
} from "./loan-parties.ts";

/**
 * Keeping what was borrowed: the borrower asks or the owner offers, the owner
 * decides, and either may take it back (gifts.ts does the giving).
 */
export const loanGifts = new Hono<{ Bindings: Env }>();

/**
 * What a give proposal needs: the loan's parties (borrower or lender only; a
 * relay reader has no say in what becomes of the book) and where the
 * proposal stands.
 */
async function giving(env: Env, loanId: string, memberId: string) {
	const party = await participants(env, loanId, memberId);
	if (!party || ![party.borrower.id, party.lender.id].includes(memberId))
		return null;
	const row = await env.DB.prepare(
		"SELECT give, give_proposed_by AS by FROM loans WHERE id = ?",
	)
		.bind(loanId)
		.first<{ give: number; by: string | null }>();
	return row ? { party, give: row.give === 1, by: row.by } : null;
}

/** Tell the other side how a proposal to give stands; news keeps it too. */
function tellGive(
	c: Context<{ Bindings: Env }>,
	party: Awaited<ReturnType<typeof participants>> & {},
	from: Party,
	to: Party,
	stage: "proposed" | "agreed" | "declined",
	by: "borrower" | "lender",
	note?: string | null,
	waiting?: boolean,
) {
	c.executionCtx.waitUntil(
		tell(c.env, {
			kind: "loan_give",
			to: to.email,
			locale: to.locale,
			url: `${c.env.APP_URL}/loans/${party.loanId}`,
			bookTitle: party.title,
			otherName: from.name,
			stage,
			by,
			...(note ? { note } : {}),
			...(waiting === undefined ? {} : { waiting }),
		}).catch((error: unknown) => log.error("loans.notify_failed", {}, error)),
	);
}

/**
 * Either side puts it forward that the borrower keeps the book. One open
 * proposal on an active loan; the other side answers.
 */
loanGifts.post("/v1/loans/:id/give", async (c) => {
	const { member, forbidden } = await viewerWith(c, "loans:write");
	if (!member) return denied(c, forbidden);
	const id = c.req.param("id");
	const parsed = ProposeGive.safeParse(
		(await c.req.json().catch(() => null)) ?? {},
	);
	if (!parsed.success) return json(c, problem(422, "Invalid proposal"));
	const found = await giving(c.env, id, member.id);
	if (!found) return json(c, problem(404, "No such loan"));
	const { party } = found;
	if (counterpart(party, member.id).suspended)
		return json(c, suspendedProblem());
	if (party.status !== "active" || found.give || found.by)
		return json(
			c,
			problem(
				409,
				"Cannot ask now",
				"The loan is not out, or a proposal is already open",
			),
		);

	const note = parsed.data.note || null;
	// Counted as written: two proposals at once leave one.
	const proposed = await c.env.DB.prepare(
		`UPDATE loans SET give_proposed_by = ?1, give_proposed_at = ?2, give_note = ?3
		  WHERE id = ?4 AND status = 'active' AND give = 0 AND give_proposed_by IS NULL`,
	)
		.bind(member.id, now(), note, id)
		.run();
	if (!proposed.meta.changes) return json(c, movedOn());

	const iAmBorrower = member.id === party.borrower.id;
	tellGive(
		c,
		party,
		iAmBorrower ? party.borrower : party.lender,
		iAmBorrower ? party.lender : party.borrower,
		"proposed",
		iAmBorrower ? "borrower" : "lender",
		note,
	);
	return c.body(null, 204);
});

/**
 * The other side's answer. Yes gives the book to the borrower and closes the
 * loan; no leaves the loan as it was. Either clears the proposal first, and
 * only the answer that clears it goes on, so taps that cross settle once.
 */
loanGifts.post("/v1/loans/:id/give/answer", async (c) => {
	const { member, forbidden } = await viewerWith(c, "loans:write");
	if (!member) return denied(c, forbidden);
	const id = c.req.param("id");
	const parsed = AnswerGive.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return json(c, problem(422, "Invalid answer"));
	const found = await giving(c.env, id, member.id);
	if (!found) return json(c, problem(404, "No such loan"));
	const { party } = found;
	if (counterpart(party, member.id).suspended)
		return json(c, suspendedProblem());
	if (party.status !== "active" || !found.by || found.by === member.id)
		return json(
			c,
			problem(
				409,
				"Nothing to answer",
				"There is no proposal for you to answer",
			),
		);

	const cleared = await c.env.DB.prepare(
		`UPDATE loans SET give_proposed_by = NULL, give_proposed_at = NULL, give_note = NULL
		  WHERE id = ? AND status = 'active' AND give_proposed_by = ?`,
	)
		.bind(id, found.by)
		.run();
	if (!cleared.meta.changes) return json(c, movedOn());

	const proposer =
		found.by === party.borrower.id ? party.borrower : party.lender;
	const by = found.by === party.borrower.id ? "borrower" : "lender";
	const me = member.id === party.borrower.id ? party.borrower : party.lender;
	if (!parsed.data.yes) {
		tellGive(c, party, me, proposer, "declined", by);
		return c.body(null, 204);
	}
	const given = await give(c.env, c.executionCtx, id, now());
	if (!given) return json(c, movedOn());
	// Only the new owner is told what happens next, and whether they may keep it.
	const where = await c.env.DB.prepare(
		`SELECT l.community_id, e.work_id FROM loans l
		   JOIN copies c ON c.id = l.copy_id JOIN editions e ON e.id = c.edition_id
		  WHERE l.id = ?`,
	)
		.bind(id)
		.first<{ community_id: string; work_id: string }>();
	const waiting =
		by === "borrower" && where
			? (await someoneWaiting(
					c.env,
					where.work_id,
					where.community_id,
					party.borrower.id,
				)) > 0
			: undefined;
	tellGive(c, party, me, proposer, "agreed", by, undefined, waiting);
	return c.json({ newCopyId: given.newCopyId });
});

/** Take back your own proposal while it is open. */
loanGifts.post("/v1/loans/:id/give/withdraw", async (c) => {
	const { member, forbidden } = await viewerWith(c, "loans:write");
	if (!member) return denied(c, forbidden);
	const id = c.req.param("id");
	const found = await giving(c.env, id, member.id);
	if (!found || !found.party.open || found.by !== member.id)
		return json(c, problem(404, "No proposal of yours"));
	const withdrawn = await c.env.DB.prepare(
		`UPDATE loans SET give_proposed_by = NULL, give_proposed_at = NULL, give_note = NULL
		  WHERE id = ? AND status = 'active' AND give_proposed_by = ?`,
	)
		.bind(id, member.id)
		.run();
	if (!withdrawn.meta.changes) return json(c, movedOn());
	return c.body(null, 204);
});
