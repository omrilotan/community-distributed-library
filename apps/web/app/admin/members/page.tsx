import { cookies } from "next/headers";
import { ArrowDown } from "@phosphor-icons/react/dist/ssr/ArrowDown";
import { ArrowUp } from "@phosphor-icons/react/dist/ssr/ArrowUp";
import type { AdminMember } from "@cdl/contracts";
import { core } from "../../../lib/core.ts";
import { strings, type Locale } from "../../../lib/i18n.ts";
import { Callout, Empty, PageHead } from "../../ui.tsx";
import { AdminTabs } from "../tabs.tsx";
import { moderatorOrNull } from "../guard.ts";
import { RowMenu } from "../../row-menu.tsx";
import { dateFormat } from "../../../lib/dates.ts";
import { titled } from "../../../lib/page-title.ts";

export const generateMetadata = titled((t) => `${t.members} · ${t.admin}`);

/** The columns the list sorts by, and which way each goes first. */
const SORTS = {
	name: "asc",
	role: "asc",
	status: "asc",
	copies: "desc",
	seen: "desc",
} as const;
type Sort = keyof typeof SORTS;
type Direction = "asc" | "desc";

const ROLE_ORDER = ["admin", "moderator", "member"];
const STATUS_ORDER = ["active", "pending", "suspended", "left"];

/**
 * Members in the order asked for. Whoever has never been seen goes last
 * either way; ties fall back to the name.
 */
function sorted(
	members: AdminMember[],
	sort: Sort,
	direction: Direction,
	locale: string,
): AdminMember[] {
	const collator = new Intl.Collator(locale, { sensitivity: "base" });
	const byName = (a: AdminMember, b: AdminMember) =>
		collator.compare(a.displayName, b.displayName);
	const sign = direction === "asc" ? 1 : -1;
	const by: Record<Sort, (a: AdminMember, b: AdminMember) => number> = {
		name: byName,
		role: (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role),
		status: (a, b) =>
			STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status),
		copies: (a, b) => a.copies - b.copies,
		seen: (a, b) => (a.lastSeenAt ?? 0) - (b.lastSeenAt ?? 0),
	};
	return [...members].sort((a, b) => {
		if (sort === "seen" && !a.lastSeenAt !== !b.lastSeenAt)
			return a.lastSeenAt ? -1 : 1;
		return sign * by[sort](a, b) || byName(a, b);
	});
}

export default async function AdminMembers({
	searchParams,
}: {
	searchParams: Promise<{
		error?: string;
		demote?: string;
		member?: string;
		erased?: string;
		sort?: string;
		dir?: string;
	}>;
}) {
	const me = await moderatorOrNull();
	const { error, demote, member: only, erased, ...order } = await searchParams;
	// Most recently seen first, unless a heading asked for another order.
	const sort: Sort =
		order.sort && order.sort in SORTS ? (order.sort as Sort) : "seen";
	const direction: Direction =
		order.dir === "asc" || order.dir === "desc" ? order.dir : SORTS[sort];
	const locale = ((await cookies()).get("locale")?.value ?? "en") as Locale;
	const t = strings(locale);
	if (!me) return <Empty title={t.moderatorsOnly} />;

	const members = await core<{ members: AdminMember[] }>("/v1/admin/members");
	// Short, so the column stays one line on a phone.
	const when = dateFormat(locale, { dateStyle: "short" });
	const everyone = members.status === 200 ? members.body.members : [];
	// One member, when a report or a book page sent the moderator here for them.
	const rows = sorted(
		only ? everyone.filter((row) => row.id === only) : everyone,
		sort,
		direction,
		locale,
	);

	// A heading that sorts by its column: tapped again, the other way round.
	const Heading = ({ column, label }: { column: Sort; label: string }) => {
		const here = column === sort;
		const next: Direction = here
			? direction === "asc"
				? "desc"
				: "asc"
			: SORTS[column];
		return (
			<th
				scope="col"
				aria-sort={
					here ? (direction === "asc" ? "ascending" : "descending") : undefined
				}
			>
				<a
					className={`sort${here ? " sort-here" : ""}`}
					href={`/admin/members?sort=${column}&dir=${next}`}
				>
					{label}
					{here ? (
						direction === "asc" ? (
							<ArrowUp aria-hidden="true" size={12} weight="bold" />
						) : (
							<ArrowDown aria-hidden="true" size={12} weight="bold" />
						)
					) : null}
				</a>
			</th>
		);
	};

	// What this viewer may change a member's role to: the admin's to decide.
	const iAmAdmin = me.role === "admin";
	const roleActions = (
		member: AdminMember,
		self: boolean,
	): [role: string, label: string][] => {
		// Only the admin gives and takes roles; a moderator can only step down.
		if (!iAmAdmin)
			return member.role === "moderator" && self ? [["self", t.demote]] : [];
		if (member.role === "admin")
			return self ? [] : [["moderator", t.removeAdmin]];
		if (member.role === "moderator")
			return [
				self ? ["self", t.demote] : ["member", t.demote],
				["admin", t.makeAdmin],
			];
		return [
			["moderator", t.promote],
			["admin", t.makeAdmin],
		];
	};

	return (
		<main>
			<PageHead title={t.admin} aside={<bdi>{me.community.name}</bdi>} />
			<AdminTabs t={t} current="members" admin={me.role === "admin"} />
			{error ? <Callout tone="warn">{t.adminActionFailed}</Callout> : null}
			{erased ? <Callout>{t.memberErased}</Callout> : null}
			{only ? (
				<p className="muted">
					<a href="/admin/members">{t.allMembers}</a>
				</p>
			) : null}
			{demote === "self" ? (
				<form
					action={`/api/admin/members/${me.id}`}
					method="post"
					className="callout callout-warn"
				>
					<p>{t.demoteSelfConfirm}</p>
					<input type="hidden" name="role" value="member" />
					<div className="actions">
						<button type="submit" className="danger">
							{t.demoteSelfYes}
						</button>
						<a href="/admin/members">{t.removeNo}</a>
					</div>
				</form>
			) : null}
			<div
				className="table-wrap"
				tabIndex={0}
				role="region"
				aria-label={t.members}
			>
				<table>
					<thead>
						<tr>
							<Heading column="name" label={t.colName} />
							<Heading column="role" label={t.colRole} />
							<Heading column="status" label={t.colStatus} />
							<Heading column="copies" label={t.colCopies} />
							<Heading column="seen" label={t.colLastSeen} />
							<th scope="col">
								<span className="sr-only">{t.manage}</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((member) => {
							const self = member.id === me.id;
							const actions = roleActions(member, self);
							// Suspending a moderator or the admin is the admin's call.
							const canSuspend =
								!self && (member.role === "member" || iAmAdmin);
							return (
								<tr key={member.id}>
									<td>
										{/* The name leads to their page; the count, to their shelves. */}
										<a href={`/admin/members/${encodeURIComponent(member.id)}`}>
											<bdi>{member.displayName}</bdi>
										</a>
									</td>
									<td>
										<span
											className={`badge${member.role === "member" ? "" : " badge-ok"}`}
										>
											{member.role === "admin"
												? t.roleAdmin
												: member.role === "moderator"
													? t.roleModerator
													: t.roleMember}
										</span>
									</td>
									<td>
										{member.status === "suspended" ? (
											<span className="badge badge-warn">
												{t.memberStatusName(member.status)}
											</span>
										) : (
											t.memberStatusName(member.status)
										)}
									</td>
									<td>
										<a href={`/?owner=${encodeURIComponent(member.id)}`}>
											{member.copies}
										</a>
									</td>
									<td>
										{member.lastSeenAt ? (
											<time
												dateTime={new Date(
													member.lastSeenAt * 1000,
												).toISOString()}
											>
												{when.format(member.lastSeenAt * 1000)}
											</time>
										) : (
											"—"
										)}
									</td>
									<td className="row-actions">
										{actions.length || canSuspend ? (
											<RowMenu label={t.actionsFor(member.displayName)}>
												{actions.map(([role, label]) =>
													role === "self" ? (
														// Demoting yourself is a mistake more often than a plan: ask first.
														<a key={role} href="/admin/members?demote=self">
															{label}
														</a>
													) : (
														<form
															key={role}
															action={`/api/admin/members/${member.id}`}
															method="post"
															className="inline"
														>
															<input type="hidden" name="role" value={role} />
															<button type="submit" className="link">
																{label}
															</button>
														</form>
													),
												)}
												{canSuspend ? (
													<form
														action={`/api/admin/members/${member.id}`}
														method="post"
														className="inline"
													>
														<input
															type="hidden"
															name="status"
															value={
																member.status === "suspended"
																	? "active"
																	: "suspended"
															}
														/>
														<button type="submit" className="link">
															{member.status === "suspended"
																? t.reinstate
																: t.suspend}
														</button>
													</form>
												) : null}
											</RowMenu>
										) : null}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</main>
	);
}
