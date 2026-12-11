import type { Locale } from "./library.ts";
import { log } from "@cdl/contracts";
import type { Env } from "./env.ts";
import { emit } from "./events.ts";
import { ulid } from "./ids.ts";
import { tell } from "./notify.ts";
import { onCopyAvailable } from "./waitlist.ts";

/** How long a given item stays with its new owner before it is lent again. */
export const GIFT_PAUSE_DAYS = 30;
/** The new owner hears this long before it goes back on the library shelf. */
export const SHELF_NOTICE_DAYS = 7;
/** How often the new owner may push that date back, as a borrower extends. */
export const PAUSE_EXTENSIONS = 2;

/**
 * An active loan ends with the item given to its borrower. They get a copy of
 * their own (N), paused for GIFT_PAUSE_DAYS and shared to the library the gift
 * happened in; the giver's copy (C) is retired, or for part of a quantity
 * keeps the rest. Relay requests on C go to the waiting list for the work at
 * the time they were asked, so they keep their place ahead of later joiners.
 *
 * One batch. N is made first, only while the loan is still active, and every
 * other write waits on N being there: N's id is fresh to this call, so a
 * second call, or one racing this, changes nothing and gets null.
 */
export async function give(
	env: Env,
	ctx: { waitUntil(promise: Promise<unknown>): void },
	loanId: string,
	at: number,
): Promise<{ newCopyId: string } | null> {
	const loan = await env.DB.prepare(
		`SELECT l.copy_id, l.borrower_id, l.community_id, l.quantity, c.quantity AS copy_quantity, e.work_id
		   FROM loans l JOIN copies c ON c.id = l.copy_id JOIN editions e ON e.id = c.edition_id
		  WHERE l.id = ? AND l.status = 'active'`,
	)
		.bind(loanId)
		.first<{
			copy_id: string;
			borrower_id: string;
			community_id: string;
			quantity: number;
			copy_quantity: number;
			work_id: string;
		}>();
	if (!loan) return null;

	const newCopyId = ulid();
	// Every write after the first: only if this call made N.
	const made = `EXISTS (SELECT 1 FROM copies WHERE id = ?1 AND given_from_loan = ?2)`;
	// The whole of C went (a single item, or a set lent whole): C is retired.
	const whole = loan.quantity >= loan.copy_quantity;
	const statements = [
		// What the item is comes along; how the giver lent it does not (note,
		// loan days, relays, give-away).
		env.DB.prepare(
			`INSERT INTO copies
			   (id, edition_id, owner_id, state, holder_id, condition, lending, relay_allowed, loan_days, note,
			    details, quantity, search_key, photos, created_at, paused_until, pause_extensions, give_away, given_from_loan)
			 SELECT ?1, c.edition_id, l.borrower_id, 'shelved', l.borrower_id, c.condition, 'paused', 0, NULL, NULL,
			        c.details, l.quantity, c.search_key, c.photos, ?3, ?4, 0, 0, l.id
			   FROM loans l JOIN copies c ON c.id = l.copy_id
			  WHERE l.id = ?2 AND l.status = 'active'`,
		).bind(newCopyId, loanId, at, at + GIFT_PAUSE_DAYS * 86_400),
		// Shared to the library the gift happened in only, where both are
		// members: C may be shared where the new owner is not.
		env.DB.prepare(
			`INSERT INTO copy_shares (copy_id, community_id)
			 SELECT ?1, community_id FROM loans WHERE id = ?2 AND ${made}`,
		).bind(newCopyId, loanId),
		// A copy made from an ask offer was on no shelf, so its work may be new here.
		env.DB.prepare(
			`INSERT OR IGNORE INTO work_communities (work_id, community_id, created_at)
			 SELECT ?3, ?4, ?5 WHERE ${made}`,
		).bind(newCopyId, loanId, loan.work_id, loan.community_id, at),
		env.DB.prepare(
			`UPDATE loans SET status = 'completed', outcome = 'given', closed_at = ?3
			  WHERE id = ?2 AND status = 'active' AND ${made}`,
		).bind(newCopyId, loanId, at),
		// Relays waiting on C join the queue for the work, dated when they
		// asked. The waitlist row takes the relay loan's id, a ULID nothing else
		// in the waitlist uses. Already queued earlier: the earlier place stays.
		env.DB.prepare(
			`INSERT INTO waitlist (id, work_id, community_id, member_id, created_at)
			 SELECT r.id, ?4, r.community_id, r.borrower_id, r.requested_at
			   FROM loans r
			  WHERE r.copy_id = ?3 AND r.of_set = 0 AND r.status IN ('requested', 'accepted')
			    AND r.id != ?2 AND r.borrower_id != ?5 AND ${made}
			 ON CONFLICT (work_id, community_id, member_id)
			 DO UPDATE SET created_at = min(waitlist.created_at, excluded.created_at)`,
		).bind(newCopyId, loanId, loan.copy_id, loan.work_id, loan.borrower_id),
		env.DB.prepare(
			`UPDATE loans SET status = 'cancelled', outcome = 'cancelled', closed_at = ?4
			  WHERE copy_id = ?3 AND of_set = 0 AND status IN ('requested', 'accepted')
			    AND id != ?2 AND ${made}
			  RETURNING id`,
		).bind(newCopyId, loanId, loan.copy_id, at),
		// C goes as removing a copy with history does. Part of a quantity comes
		// off its count instead; a set's copy never left its owner's shelf, so
		// its state is the one a return would leave it in, unchanged.
		env.DB.prepare(
			`UPDATE copies SET state = 'retired' WHERE id = ?3 AND quantity <= ?4 AND ${made}`,
		).bind(newCopyId, loanId, loan.copy_id, loan.quantity),
		env.DB.prepare(
			`UPDATE copies SET quantity = quantity - ?4 WHERE id = ?3 AND quantity > ?4 AND ${made}`,
		).bind(newCopyId, loanId, loan.copy_id, loan.quantity),
		// Down to one, with that one asked for or out on a loan of the set: it
		// is a single item from now on (single-item code reads `quantity = 1`),
		// so its loan becomes an ordinary one and C takes the state a single
		// item at that stage has. Otherwise a second neighbour could ask for
		// it, or the waiting list be offered it, while it is promised or out.
		// Its return or handover then moves C as for any single item.
		env.DB.prepare(
			`UPDATE loans SET of_set = 0
			  WHERE copy_id = ?3 AND of_set = 1 AND status IN ('requested', 'accepted', 'active')
			    AND (SELECT quantity FROM copies WHERE id = ?3 AND state != 'retired') = 1
			    AND ${made}`,
		).bind(newCopyId, loanId, loan.copy_id),
		env.DB.prepare(
			`UPDATE copies
			    SET state = CASE WHEN EXISTS (SELECT 1 FROM loans o WHERE o.copy_id = ?3 AND o.status = 'active')
			                     THEN 'on_loan' ELSE 'reserved' END,
			        holder_id = coalesce((SELECT o.borrower_id FROM loans o WHERE o.copy_id = ?3 AND o.status = 'active'), owner_id)
			  WHERE id = ?3 AND quantity = 1 AND state = 'shelved'
			    AND EXISTS (SELECT 1 FROM loans o WHERE o.copy_id = ?3 AND o.status IN ('accepted', 'active'))
			    AND ${made}`,
		).bind(newCopyId, loanId, loan.copy_id),
		// Nothing is held on a set, and C stays lendable if any is left. As
		// releaseHolds, only for this call's gift.
		...(whole
			? [
					env.DB.prepare(
						`UPDATE waitlist SET offered_copy_id = NULL, offer_expires_at = NULL
						  WHERE offered_copy_id = ?3 AND ${made}`,
					).bind(newCopyId, loanId, loan.copy_id),
				]
			: []),
		// As dropStaleHandoffs, only for this call's gift: handoffs on the given
		// loan and the cancelled relays no longer have a stage to wait for.
		env.DB.prepare(
			`UPDATE handoffs SET status = 'cancelled'
			  WHERE status IN ('proposed', 'agreed')
			    AND loan_id IN (SELECT id FROM loans WHERE copy_id = ?3)
			    AND NOT EXISTS (
			      SELECT 1 FROM loans l
			       WHERE l.id = handoffs.loan_id
			         AND ((handoffs.direction = 'out' AND l.status = 'accepted')
			           OR (handoffs.direction = 'back' AND l.status = 'active')))
			    AND ${made}`,
		).bind(newCopyId, loanId, loan.copy_id),
	];
	const written = await env.DB.batch<{ id: string }>(statements);
	if (!written[0]?.meta.changes) return null;
	const cancelled = (written[5]?.results ?? []).map((row) => row.id);
	// The outcome the feature exists for (its failure is give.failed, logged by
	// the caller): ids and whether the whole copy went, nothing about people.
	log.info("give.completed", { loanId, newCopyId, whole });

	for (const id of [loanId, ...cancelled]) {
		ctx.waitUntil(
			env.CONVO.closed(id, at).catch((error: unknown) =>
				log.error("convo.close_failed", { id }, error),
			),
		);
		ctx.waitUntil(emit(env, ctx, "loan.closed", { loanId: id }));
	}
	ctx.waitUntil(
		emit(env, ctx, whole ? "copy.retired" : "copy.state_changed", {
			copyId: loan.copy_id,
		}),
	);
	ctx.waitUntil(emit(env, ctx, "copy.listed", { copyId: newCopyId }));
	if (cancelled.length > 0)
		ctx.waitUntil(
			tellQueued(env, cancelled, loan.borrower_id).catch((error: unknown) =>
				log.error("give.queued_notify_failed", { loanId }, error),
			),
		);
	return { newCopyId };
}

/**
 * Whoever asked for the item before it was given has been put on the waiting
 * list for it: they hear that, not nothing. Active members only, and not the
 * borrower it was given to.
 */
async function tellQueued(env: Env, loanIds: string[], givenTo: string) {
	const rows = await env.DB.prepare(
		`SELECT r.borrower_id AS member_id, m.email, m.locale, e.title, e.work_id
		   FROM loans r
		   JOIN members m ON m.id = r.borrower_id
		   JOIN memberships ms ON ms.member_id = r.borrower_id AND ms.community_id = r.community_id
		                      AND ms.status = 'active'
		   JOIN copies c ON c.id = r.copy_id JOIN editions e ON e.id = c.edition_id
		  WHERE r.id IN (SELECT value FROM json_each(?2)) AND r.borrower_id != ?1`,
	)
		.bind(givenTo, JSON.stringify(loanIds))
		.all<{
			member_id: string;
			email: string;
			locale: Locale;
			title: string;
			work_id: string;
		}>();
	for (const row of rows.results)
		await tell(env, {
			kind: "loan_give",
			to: row.email,
			locale: row.locale,
			url: `${env.APP_URL}/works/${row.work_id}`,
			bookTitle: row.title,
			// Who got it is not the requester's to know: the notice names no one.
			otherName: "",
			stage: "queued",
			by: "lender",
		}).catch((error: unknown) =>
			log.error(
				"give.queued_notify_failed",
				{ memberId: row.member_id },
				error,
			),
		);
}

/**
 * How many neighbours wait for the work in this library, the new owner
 * aside, each counted once: the waiting list, and open relay requests on any
 * copy of it. While any do, a given copy goes back on the shelf rather than
 * being kept. Only active members, as only they are ever offered a copy.
 * (routes-loans.ts counts the same for a loan: keep the two in step.)
 */
export async function someoneWaiting(
	env: Env,
	workId: string,
	communityId: string,
	exceptMember: string,
): Promise<number> {
	const row = await env.DB.prepare(
		`SELECT count(*) AS n FROM (
		   SELECT w.member_id FROM waitlist w
		     JOIN memberships ms ON ms.member_id = w.member_id AND ms.community_id = w.community_id
		                        AND ms.status = 'active'
		    WHERE w.work_id = ?1 AND w.community_id = ?2 AND w.member_id != ?3
		   UNION
		   SELECT r.borrower_id FROM loans r
		     JOIN copies rc ON rc.id = r.copy_id JOIN editions re ON re.id = rc.edition_id
		    WHERE re.work_id = ?1 AND r.community_id = ?2
		      AND r.status IN ('requested', 'accepted') AND r.relay_from IS NOT NULL
		      AND r.borrower_id != ?3
		 )`,
	)
		.bind(workId, communityId, exceptMember)
		.first<{ n: number }>();
	return row?.n ?? 0;
}

/**
 * Daily: given items whose pause has run out go back on the library shelf
 * (lendable, no date) and the waiting list is offered them; and their owners
 * hear a week before. A copy paused by hand has no date and is never touched.
 * Each copy on its own: one failing leaves the rest.
 */
export async function returnGivenToShelf(
	env: Env,
	at: number,
): Promise<{ soon: number; back: number }> {
	const counts = { soon: 0, back: 0 };
	const day = 86_400;

	const due = await env.DB.prepare(
		`SELECT c.id, c.paused_until, m.email, m.locale, e.title, e.work_id,
		        ${ACTIVE} AS active
		   FROM copies c JOIN editions e ON e.id = c.edition_id JOIN members m ON m.id = c.owner_id
		  WHERE c.paused_until IS NOT NULL AND c.paused_until <= ? AND c.state != 'retired'
		  LIMIT 200`,
	)
		.bind(at)
		.all<ShelfRow>();
	for (const copy of due.results) {
		try {
			// Whoever flips it tells: two passes at once send one notice.
			const flipped = await env.DB.prepare(
				`UPDATE copies SET lending = 'lendable', paused_until = NULL
				  WHERE id = ? AND paused_until IS NOT NULL AND paused_until <= ?`,
			)
				.bind(copy.id, at)
				.run();
			if (!flipped.meta.changes) continue;
			counts.back += 1;
			log.info("shelf_return.back", { id: copy.id });
			await onCopyAvailable(env, copy.id).catch((error: unknown) =>
				log.error("waitlist.offer_failed", { id: copy.id }, error),
			);
			// An owner who has left or is suspended is not written to.
			if (!copy.active) continue;
			await tell(env, {
				kind: "shelf_return",
				to: copy.email,
				locale: copy.locale,
				url: `${env.APP_URL}/works/${copy.work_id}`,
				bookTitle: copy.title,
				at,
				stage: "back",
			}).catch((error: unknown) =>
				log.error("shelf_return.notify_failed", { id: copy.id }, error),
			);
		} catch (error) {
			log.error("shelf_return.failed", { id: copy.id }, error);
		}
	}

	// The week's notice, any time in the last week (a missed day is caught up
	// on the next pass). Claimed per copy before telling: it sets when the
	// owner was told, and a pause pushed back so its date is later than the
	// one told for re-arms it (told before date - a week).
	const week = SHELF_NOTICE_DAYS * day;
	const soon = await env.DB.prepare(
		`SELECT c.id, c.paused_until, m.email, m.locale, e.title, e.work_id,
		        ${ACTIVE} AS active,
		        (SELECT community_id FROM copy_shares WHERE copy_id = c.id LIMIT 1) AS community_id,
		        c.owner_id
		   FROM copies c JOIN editions e ON e.id = c.edition_id JOIN members m ON m.id = c.owner_id
		  WHERE c.paused_until > ?1 AND c.paused_until - ?1 <= ?2 AND c.lending = 'paused'
		    AND c.state != 'retired'
		    AND (c.shelf_notice_at IS NULL OR c.shelf_notice_at < c.paused_until - ?2)
		  LIMIT 200`,
	)
		.bind(at, week)
		.all<ShelfRow>();
	for (const copy of soon.results) {
		try {
			const claimed = await env.DB.prepare(
				`UPDATE copies SET shelf_notice_at = ?1
				  WHERE id = ?2 AND paused_until > ?1 AND paused_until - ?1 <= ?3
				    AND (shelf_notice_at IS NULL OR shelf_notice_at < paused_until - ?3)`,
			)
				.bind(at, copy.id, week)
				.run();
			if (!claimed.meta.changes || !copy.active) continue;
			await tell(env, {
				kind: "shelf_return",
				to: copy.email,
				locale: copy.locale,
				url: `${env.APP_URL}/works/${copy.work_id}`,
				bookTitle: copy.title,
				at: copy.paused_until,
				stage: "soon",
				// Decided now, as keeping it to themselves is refused while any wait.
				waiting:
					(await someoneWaiting(
						env,
						copy.work_id,
						copy.community_id ?? "",
						copy.owner_id ?? "",
					)) > 0,
			});
			counts.soon += 1;
		} catch (error) {
			log.error("shelf_return.failed", { id: copy.id }, error);
		}
	}
	return counts;
}

const ACTIVE = `EXISTS (SELECT 1 FROM copy_shares cs JOIN memberships om ON om.community_id = cs.community_id
		                      AND om.member_id = c.owner_id AND om.status = 'active'
		                  WHERE cs.copy_id = c.id)`;

interface ShelfRow {
	id: string;
	paused_until: number;
	email: string;
	locale: Locale;
	title: string;
	work_id: string;
	community_id?: string;
	owner_id?: string;
	/** The owner is an active member of the library it is shared to. */
	active: number;
}
