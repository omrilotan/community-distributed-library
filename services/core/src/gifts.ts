import { log } from "@cdl/contracts";
import type { Env } from "./env.ts";
import { emit } from "./events.ts";
import { ulid } from "./ids.ts";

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
	return { newCopyId };
}

/**
 * How many neighbours wait for the work in this library, the new owner
 * aside: while any do, a given copy goes back on the shelf rather than being
 * kept. Only active members, as only they are ever offered a copy.
 */
export async function someoneWaiting(
	env: Env,
	workId: string,
	communityId: string,
	exceptMember: string,
): Promise<number> {
	const row = await env.DB.prepare(
		`SELECT count(*) AS n FROM waitlist w
		   JOIN memberships ms ON ms.member_id = w.member_id AND ms.community_id = w.community_id
		                      AND ms.status = 'active'
		  WHERE w.work_id = ? AND w.community_id = ? AND w.member_id != ?`,
	)
		.bind(workId, communityId, exceptMember)
		.first<{ n: number }>();
	return row?.n ?? 0;
}
