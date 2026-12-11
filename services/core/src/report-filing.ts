import type { Locale } from "./library.ts";
import { log } from "@cdl/contracts";
import type { Env } from "./env.ts";
import { tell } from "./notify.ts";

/** The row a report is: one place for the columns, whoever files it. */
export function insertReport(
	env: Env,
	report: {
		id: string;
		communityId: string;
		reporterId: string;
		subjectId: string;
		loanId: string;
		kind: string;
		body: string | null;
		at: number;
	},
	/** Filed only if the statement before it in the batch changed a row. */
	afterChange = false,
) {
	return env.DB.prepare(
		`INSERT INTO reports (id, community_id, reporter_id, subject_member, loan_id, kind, body, status, created_at)
		 SELECT ?, ?, ?, ?, ?, ?, ?, 'open', ?
		  WHERE ? OR changes() > 0`,
	).bind(
		report.id,
		report.communityId,
		report.reporterId,
		report.subjectId,
		report.loanId,
		report.kind,
		report.body,
		report.at,
		afterChange ? 0 : 1,
	);
}

/** Moderators hear straight away; a report is a request for a human. */
export async function tellModerators(
	env: Env,
	ctx: Pick<ExecutionContext, "waitUntil">,
	report: {
		communityId: string;
		reporterId: string;
		subjectId: string;
		kind: string;
		bookTitle: string;
		body: string | null;
	},
) {
	const names = await env.DB.prepare(
		"SELECT id, display_name FROM members WHERE id IN (?, ?)",
	)
		.bind(report.reporterId, report.subjectId)
		.all<{ id: string; display_name: string }>();
	const name = (memberId: string) =>
		names.results.find((row) => row.id === memberId)?.display_name ?? "";
	const moderators = await env.DB.prepare(
		`SELECT m.email, m.locale FROM memberships ms JOIN members m ON m.id = ms.member_id
		  WHERE ms.community_id = ? AND ms.role IN ('moderator', 'admin') AND ms.status = 'active' AND m.id != ?`,
	)
		.bind(report.communityId, report.reporterId)
		.all<{ email: string; locale: Locale }>();
	ctx.waitUntil(
		Promise.all(
			moderators.results.map((row) =>
				tell(env, {
					kind: "report",
					to: row.email,
					locale: row.locale,
					url: `${env.APP_URL}/admin`,
					reportKind: report.kind,
					reporterName: name(report.reporterId),
					subjectName: name(report.subjectId),
					bookTitle: report.bookTitle,
					body: report.body,
				}),
			),
		).catch((error: unknown) => log.error("reports.notify_failed", {}, error)),
	);
}
