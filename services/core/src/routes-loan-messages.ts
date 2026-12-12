import { Hono } from "hono";
import { PostMessage, problem, type LoanThread, log } from "@cdl/contracts";
import type { Env } from "./env.ts";
import { stillHeld, tell } from "./notify.ts";
import { viewerWith } from "./auth.ts";
import { now } from "./ids.ts";
import { denied, json } from "./problem.ts";
import { markRead } from "./unread.ts";
import {
	counterpart,
	participants,
	suspendedProblem,
	NUDGE_COOLDOWN,
} from "./loan-parties.ts";
import { loanReports } from "./routes-loan-views.ts";

/** What the two sides of a loan say to each other: a nudge, and the thread. */
export const loanMessages = new Hono<{ Bindings: Env }>();

/** A reminder to the other side, once a day per side, worded by the loan's stage. */
loanMessages.post("/v1/loans/:id/nudge", async (c) => {
	const { member, forbidden } = await viewerWith(c, "loans:write");
	if (!member) return denied(c, forbidden);
	const id = c.req.param("id");
	const party = await participants(c.env, id, member.id);
	if (!party || !party.open) return json(c, problem(404, "No open loan"));
	if (counterpart(party, member.id).suspended)
		return json(c, suspendedProblem());

	const iAmBorrower = member.id === party.borrower.id;
	// A request the owner has not heard of yet is not theirs to be nudged about.
	if (await stillHeld(c.env, id))
		return json(
			c,
			problem(
				409,
				"Not sent yet",
				"The owner hears about the request in a few minutes",
			),
		);
	// Each side has a nudge a day; on a relay the reader handing it on too.
	const iAmRelay = member.id === party.relay?.id;
	const column = iAmBorrower
		? "borrower_nudged_at"
		: iAmRelay
			? "relay_nudged_at"
			: "lender_nudged_at";
	const row = await c.env.DB.prepare(
		`SELECT status, due_at, ${column} AS last FROM loans WHERE id = ?`,
	)
		.bind(id)
		.first<{ status: string; due_at: number | null; last: number | null }>();
	if (!row) return json(c, problem(404, "No open loan"));
	const at = now();
	if (row.last && at - row.last < NUDGE_COOLDOWN) {
		return json(
			c,
			problem(429, "Already nudged today", "One nudge a day is plenty"),
		);
	}

	const stage =
		row.status === "requested"
			? "answer"
			: row.status === "accepted"
				? "handoff"
				: row.due_at && at > row.due_at
					? "overdue"
					: "due";
	const days = row.due_at ? Math.ceil(Math.abs(row.due_at - at) / 86_400) : 0;

	// Counted as written: two taps in the same second nudge once.
	const nudged = await c.env.DB.prepare(
		`UPDATE loans SET ${column} = ?1
		  WHERE id = ?2 AND (${column} IS NULL OR ${column} <= ?3)`,
	)
		.bind(at, id, at - NUDGE_COOLDOWN)
		.run();
	if (!nudged.meta.changes)
		return json(
			c,
			problem(429, "Already nudged today", "One nudge a day is plenty"),
		);
	const other = counterpart(party, member.id);
	const me = iAmBorrower
		? party.borrower
		: iAmRelay
			? party.relay!
			: party.lender;
	c.executionCtx.waitUntil(
		tell(c.env, {
			kind: "loan_nudge",
			to: other.email,
			locale: other.locale,
			url: `${c.env.APP_URL}/loans/${id}`,
			bookTitle: party.title,
			fromName: me.name,
			stage,
			days,
		}).catch((error: unknown) => log.error("loans.notify_failed", {}, error)),
	);
	return c.body(null, 204);
});

/**
 * The loan's thread. Only the two parties can read or write; core resolves
 * who they are and lets `convo` keep the words (decision 0004).
 */
loanMessages.get("/v1/loans/:id/messages", async (c) => {
	const { member, forbidden } = await viewerWith(c, "messages:read");
	if (!member) return denied(c, forbidden);
	const party = await participants(c.env, c.req.param("id"), member.id);
	if (!party) return json(c, problem(404, "No such loan"));

	const [messages, , reports] = await Promise.all([
		c.env.CONVO.thread(party.loanId),
		// Reading the thread is what marks the loan read.
		markRead(c.env, member.id, party.loanId),
		// A report is between its author and the moderators: the member it is
		// about sees nothing of it here.
		loanReports(c.env, party.loanId, member.id),
	]);
	const thread: LoanThread = {
		loanId: party.loanId,
		viewerId: member.id,
		participants: {
			[party.borrower.id]: party.borrower.name,
			[party.lender.id]: party.lender.name,
		},
		messages,
		reports,
		open: party.open,
	};
	return c.json(thread);
});

loanMessages.post("/v1/loans/:id/messages", async (c) => {
	const { member, forbidden } = await viewerWith(c, "messages:write");
	if (!member) return denied(c, forbidden);
	const party = await participants(c.env, c.req.param("id"), member.id);
	if (!party) return json(c, problem(404, "No such loan"));
	if (!party.open)
		return json(c, problem(409, "Loan closed", "This conversation is over"));

	const parsed = PostMessage.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return json(c, problem(422, "Empty message"));
	if (counterpart(party, member.id).suspended)
		return json(c, suspendedProblem());

	const message = await c.env.CONVO.post(
		party.loanId,
		member.id,
		parsed.data.body,
		member.client,
	);
	// On a relay the borrower is writing to the reader handing it on.
	const other = counterpart(party, member.id);
	// Named as who wrote it: on a relay that can be the reader handing it on.
	const me =
		member.id === party.borrower.id
			? party.borrower
			: member.id === party.lender.id
				? party.lender
				: (party.relay ?? party.lender);
	// The request itself has not reached the owner yet: the message waits in
	// its thread, and the request's own notice brings them to it.
	const waiting =
		other.id === party.lender.id && (await stillHeld(c.env, party.loanId));
	if (!waiting)
		c.executionCtx.waitUntil(
			tell(c.env, {
				kind: "loan_message",
				to: other.email,
				locale: other.locale,
				url: `${c.env.APP_URL}/loans/${party.loanId}`,
				bookTitle: party.title,
				fromName: me.name,
				body: message.body,
			}).catch((error: unknown) => log.error("loans.notify_failed", {}, error)),
		);
	return c.json(message, 201);
});
