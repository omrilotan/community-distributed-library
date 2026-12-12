import type { Locale } from "./library.ts";
import { problem } from "@cdl/contracts";
import type { Env } from "./env.ts";

/**
 * Who is on a loan, and who the caller deals with on it. What every loan
 * route asks before it lets a member read or change one.
 */

export interface Party {
	id: string;
	name: string;
	email: string;
	locale: Locale;
	/** Suspended by the moderators: the loan goes on, but nobody writes to them. */
	suspended: boolean;
}

/**
 * Who the caller deals with on a loan: the borrower deals with whoever hands
 * the book over (the reader before them on a relay, else the owner); the
 * owner and that reader deal with the borrower.
 */
export function counterpart(
	party: {
		borrower: Party;
		lender: Party;
		relay: Party | null;
		status: string;
	},
	memberId: string,
): Party {
	if (memberId !== party.borrower.id) return party.borrower;
	const handingOver = ["requested", "accepted"].includes(party.status);
	return (handingOver && party.relay) || party.lender;
}

/** Two answers crossed: the loan changed between reading and writing it. */
export function movedOn() {
	return problem(409, "The loan has moved on", "Someone changed it just now");
}

/** Nobody writes to a suspended member; the moderators take it from here. */
export function suspendedProblem() {
	return problem(
		409,
		"Member suspended",
		"This member is suspended. Tell the moderators about the loan instead.",
	);
}

/**
 * The loan, if the caller is one of its parties: borrower, lender, or on a
 * relay the reader handing the book on, who has the handoff to arrange.
 */
export async function participants(env: Env, loanId: string, memberId: string) {
	const row = await env.DB.prepare(
		`SELECT l.id, l.status, e.title,
		        b.id AS b_id, b.display_name AS b_name, b.email AS b_email, b.locale AS b_locale,
		        o.id AS o_id, o.display_name AS o_name, o.email AS o_email, o.locale AS o_locale,
		        r.id AS r_id, r.display_name AS r_name, r.email AS r_email, r.locale AS r_locale,
		        EXISTS (SELECT 1 FROM memberships ms WHERE ms.member_id = b.id AND ms.community_id = l.community_id AND ms.status = 'suspended') AS b_suspended, EXISTS (SELECT 1 FROM memberships ms WHERE ms.member_id = o.id AND ms.community_id = l.community_id AND ms.status = 'suspended') AS o_suspended, EXISTS (SELECT 1 FROM memberships ms WHERE ms.member_id = r.id AND ms.community_id = l.community_id AND ms.status = 'suspended') AS r_suspended
		   FROM loans l
		   JOIN copies c ON c.id = l.copy_id
		   JOIN editions e ON e.id = c.edition_id
		   JOIN members b ON b.id = l.borrower_id
		   JOIN members o ON o.id = l.lender_id
		   LEFT JOIN members r ON r.id = l.relay_from
		  WHERE l.id = ? AND (l.borrower_id = ? OR l.lender_id = ?
		        OR (l.relay_from = ? AND l.status IN ('requested', 'accepted')))`,
	)
		.bind(loanId, memberId, memberId, memberId)
		.first<{
			id: string;
			status: string;
			title: string;
			b_id: string;
			b_name: string;
			b_email: string;
			b_locale: Locale;
			o_id: string;
			o_name: string;
			o_email: string;
			o_locale: Locale;
			r_id: string | null;
			r_name: string | null;
			r_email: string | null;
			r_locale: Locale | null;
			b_suspended: number;
			o_suspended: number;
			r_suspended: number;
		}>();
	if (!row) return null;
	const borrower: Party = {
		id: row.b_id,
		name: row.b_name,
		email: row.b_email,
		locale: row.b_locale,
		suspended: row.b_suspended === 1,
	};
	const lender: Party = {
		id: row.o_id,
		name: row.o_name,
		email: row.o_email,
		locale: row.o_locale,
		suspended: row.o_suspended === 1,
	};
	const relay: Party | null = row.r_id
		? {
				id: row.r_id,
				name: row.r_name ?? "",
				email: row.r_email ?? "",
				locale: row.r_locale ?? "en",
				suspended: row.r_suspended === 1,
			}
		: null;
	return {
		loanId: row.id,
		title: row.title,
		borrower,
		lender,
		relay,
		status: row.status,
		open: ["requested", "accepted", "active"].includes(row.status),
	};
}

/** A side may nudge the other once a day; the loans list says when it may again. */
export const NUDGE_COOLDOWN = 24 * 3600;
