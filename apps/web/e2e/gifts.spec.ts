import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
	expect,
	test,
	type APIRequestContext,
	type Page,
} from "@playwright/test";
import { BORROWER, CORE, OWNER, asMember } from "./library.ts";
import { strings } from "../lib/i18n.ts";
import { rememberLibraryType } from "../lib/library-type.ts";
import { dateFormat } from "../lib/dates.ts";

/**
 * Gifts: a borrower asks to keep what they borrowed, an owner gives it, the
 * new owner decides when it goes back on the library shelf; an owner lists
 * something as free to a good home; and a missed handoff is one tap.
 *
 * The browser is always Sam (the shared session); Dana and a third
 * neighbour, Noa, act through core.
 */
const NOA = {
	id: "01J0MEMBER00000000000NOA0",
	email: "noa@example.com",
};
const COMMUNITY = "01J0COMMUNITY0000000FINCH";

const run = promisify(execFile);

// Written for either kind of library: the words expected are the ones the
// library speaks, so read which it is before the tests are laid out.
const library = (await fetch(`${CORE}/v1/community`)
	.then((answer) => answer.json())
	.catch(() => null)) as { type?: "books" | "things" } | null;
rememberLibraryType(library?.type ?? "books");

/** A book, or a thing in a library of things. */
async function list(request: APIRequestContext, owner: string, title: string) {
	return asMember(
		request,
		owner,
		"/v1/copies",
		library?.type === "things"
			? { thing: { name: title, quantity: 1 } }
			: { manual: { title, authors: ["A Giver"] } },
	);
}
const root = fileURLToPath(new URL("../../..", import.meta.url));

/** A statement on the local database: what no route lets a test do. */
async function sql(command: string) {
	await run(
		"npx",
		[
			"wrangler",
			"d1",
			"execute",
			"cdl-core",
			"--local",
			"--persist-to",
			".wrangler/state",
			"-c",
			"services/core/wrangler.jsonc",
			"--command",
			command,
		],
		{ cwd: root },
	);
}

async function patch(
	request: APIRequestContext,
	memberId: string,
	path: string,
	data: unknown,
) {
	const response = await request.fetch(`${CORE}${path}`, {
		method: "PATCH",
		headers: { "X-Member-Id": memberId, "content-type": "application/json" },
		data,
	});
	return response.status();
}

/** Listed by `owner`, borrowed by `borrower`, handed over: an active loan. */
async function activeLoan(
	request: APIRequestContext,
	owner: string,
	borrower: string,
	title: string,
) {
	const copy = await list(request, owner, title);
	const loan = await asMember(request, borrower, "/v1/loans", {
		copyId: copy.body.id,
	});
	await asMember(request, owner, `/v1/loans/${loan.body.id}/accept`, {});
	await asMember(request, owner, `/v1/loans/${loan.body.id}/handed`, {});
	return {
		copyId: copy.body.id as string,
		workId: copy.body.workId as string,
		loanId: loan.body.id as string,
	};
}

/**
 * When core closed a loan, as the page shows it: read from core, so a run
 * that crosses midnight still agrees with the page.
 */
async function closedAt(request: APIRequestContext, loanId: string) {
	const mine = await asMember(request, BORROWER.id, "/v1/me/loans");
	const all = [...mine.body.borrowing, ...mine.body.lending] as {
		id: string;
		closedAt: number;
	}[];
	const closed = all.find((one) => one.id === loanId)?.closedAt;
	if (!closed) throw new Error(`Loan ${loanId} is not closed yet`);
	return closed * 1000;
}

/** The keep-it levers of one loan, on a page that may show several. */
const giveFor = (page: Page, loanId: string) =>
	page.locator(".give", {
		has: page.locator(`form[action="/api/loans/${loanId}"]`),
	});

/**
 * A loan's page, ready to be tapped. The page scrolls to its latest message
 * once its script is live (app/loans/[id]/page.tsx, ScrollToEnd), so a tap
 * sent before that lands where the button no longer is.
 */
async function openLoan(page: Page, loanId: string) {
	await page.goto(`/loans/${loanId}`);
	await expect(page.locator("html")).toHaveAttribute("data-form-guard", "on");
}

test.beforeAll(async () => {
	// A third neighbour, to be the one waiting.
	await sql(
		`INSERT OR IGNORE INTO members (id, email, display_name, area_lat, area_lng, area_label, locale, created_at)
		 VALUES ('${NOA.id}', '${NOA.email}', 'Noa', 51.6, -0.19, 'Church End', 'en', unixepoch());
		 INSERT OR IGNORE INTO memberships (member_id, community_id, role, status, joined_at)
		 VALUES ('${NOA.id}', '${COMMUNITY}', 'member', 'active', unixepoch());`,
	);
});

for (const locale of ["en", "he"] as const) {
	const t = strings(locale);
	const day = dateFormat(locale, { dateStyle: "medium" });

	test.describe(`gifts (${locale})`, () => {
		test.beforeEach(async ({ context }) => {
			await context.addCookies([
				{ name: "locale", value: locale, url: "http://localhost:3000" },
			]);
		});

		test("a borrower asks to keep it, and decides when it goes back", async ({
			page,
			request,
		}) => {
			const loan = await activeLoan(
				request,
				OWNER.id,
				BORROWER.id,
				`Keep Me ${locale} ${Date.now()}`,
			);
			await openLoan(page, loan.loanId);
			// Other loans with Dana may share the page: this one's levers.
			const levers = giveFor(page, loan.loanId);
			await levers.locator('input[name="note"]').fill("I would read it again");
			await levers.getByRole("button", { name: t.askToKeep }).click();
			await expect(levers.getByText(t.youAskedToKeep)).toBeVisible();
			await expect(levers.getByText("I would read it again")).toBeVisible();
			await expect(
				levers.getByRole("button", { name: t.giveWithdraw }),
			).toBeVisible();

			// Dana says yes; the loan ends as given.
			const yes = await asMember(
				request,
				OWNER.id,
				`/v1/loans/${loan.loanId}/give/answer`,
				{ yes: true },
			);
			const newCopyId = yes.body.newCopyId as string;
			await openLoan(page, loan.loanId);
			await expect(
				page.getByText(
					t.givenToYou(day.format(await closedAt(request, loan.loanId))),
				),
			).toBeVisible();
			await expect(page.locator(".chat-head .badge")).toHaveText(
				t.loanStatus("completed", "given"),
			);

			// The loans list says given, not returned.
			await page.goto("/loans?past=1");
			await expect(
				page
					.locator(".card .badge", {
						hasText: t.loanStatus("completed", "given"),
					})
					.first(),
			).toBeVisible();

			// Sam's new copy: where it came from, and when it goes back.
			await page.goto(`/shelf/${newCopyId}`);
			await expect(
				page.getByText(t.givenFrom("Dana", ""), { exact: false }).first(),
			).toBeVisible();
			await expect(page.locator(".gift-pause")).toContainText(
				t.backOnShelfOn(""),
			);
			await expect(
				page.getByRole("button", { name: t.lendItNow }),
			).toBeVisible();
			// Lend now, keep it or wait longer: three choices of equal weight,
			// so the page pushes the new owner towards none of them.
			const choices = page.locator(".gift-pause .actions button");
			await expect(choices).toHaveCount(3);
			expect(
				new Set(
					await choices.evaluateAll((buttons) =>
						buttons.map((button) => {
							const style = getComputedStyle(button);
							return [
								button.className,
								style.backgroundColor,
								style.borderTopWidth,
								style.fontSize,
							].join("|");
						}),
					),
				).size,
			).toBe(1);
			await page.getByRole("button", { name: t.keepToMyself }).click();
			await expect(page.getByText(t.pauseKept)).toBeVisible();
			await expect(page.locator(".gift-pause")).toHaveCount(0);
		});

		test("an owner sees who waits, and gives it", async ({ page, request }) => {
			const loan = await activeLoan(
				request,
				BORROWER.id,
				OWNER.id,
				`Give Me ${locale} ${Date.now()}`,
			);
			// Noa waits for the book.
			await asMember(request, NOA.id, "/v1/waitlist", { workId: loan.workId });
			await asMember(request, OWNER.id, `/v1/loans/${loan.loanId}/give`, {
				note: "It is a favourite",
			});

			await openLoan(page, loan.loanId);
			const levers = giveFor(page, loan.loanId);
			await expect(levers.getByText(t.theyAskToKeep("Dana"))).toBeVisible();
			await expect(levers.getByText("It is a favourite")).toBeVisible();
			await expect(
				levers.getByText(t.giveWaitingLender(1, "Dana")),
			).toBeVisible();
			await levers.getByRole("button", { name: t.giveItTo("Dana") }).click();
			// The click posts the form: read when it closed only once it has.
			await expect(page.locator(".chat-head .badge")).toHaveText(
				t.loanStatus("completed", "given"),
			);
			await expect(
				page.getByText(
					t.givenTo("Dana", day.format(await closedAt(request, loan.loanId))),
				),
			).toBeVisible();
		});

		test("a borrower says yes to an offer, and lands on what is now theirs", async ({
			page,
			request,
		}) => {
			const loan = await activeLoan(
				request,
				OWNER.id,
				BORROWER.id,
				`Offered ${locale} ${Date.now()}`,
			);
			await asMember(request, OWNER.id, `/v1/loans/${loan.loanId}/give`, {});
			await openLoan(page, loan.loanId);
			const levers = giveFor(page, loan.loanId);
			await expect(levers.getByText(t.theyOfferToKeep("Dana"))).toBeVisible();
			await levers.getByRole("button", { name: t.giveYesThanks }).click();
			await expect(page).toHaveURL(/\/shelf\/[0-9A-Z]{26}$/);
			await expect(page.locator(".gift-pause")).toContainText(
				t.backOnShelfOn(""),
			);
		});

		test("free to a good home shows on the shelves, to be asked for", async ({
			page,
			request,
		}) => {
			// Sam switches one of their own.
			const mine = await list(
				request,
				BORROWER.id,
				`Mine Free ${locale} ${Date.now()}`,
			);
			await page.goto(`/shelf/${mine.body.id}`);
			const gift = page.getByLabel(new RegExp(`^${t.choiceGift}`));
			await gift.check();
			await page.getByRole("button", { name: t.save }).click();
			await expect(page.getByText(t.saved)).toBeVisible();
			await expect(gift).toBeChecked();

			// Dana's, as a neighbour sees it.
			const title = `Dana Free ${locale} ${Date.now()}`;
			const theirs = await list(request, OWNER.id, title);
			expect(
				await patch(request, OWNER.id, `/v1/copies/${theirs.body.id}`, {
					giveAway: true,
				}),
			).toBe(204);
			await page.goto(`/?q=${encodeURIComponent(title)}`);
			const tile = page.locator("#listing .tile", { hasText: title });
			await expect(tile.getByText(t.giveAwayChip)).toBeVisible();
			await tile.click();
			await expect(
				page.getByRole("button", { name: t.askForIt }),
			).toBeVisible();
		});

		test("they didn't come, once the time has passed", async ({
			page,
			request,
		}) => {
			// A run that stopped half way leaves its loan accepted, and loans
			// at one stage with Dana share a page: start from none.
			const before = await asMember(request, BORROWER.id, "/v1/me/loans");
			for (const stale of before.body.borrowing as {
				id: string;
				status: string;
				copy: { title: string };
			}[])
				if (
					stale.status === "accepted" &&
					stale.copy.title.startsWith("No Show")
				)
					await asMember(
						request,
						BORROWER.id,
						`/v1/loans/${stale.id}/cancel`,
						{},
					);
			const copy = await list(
				request,
				OWNER.id,
				`No Show ${locale} ${Date.now()}`,
			);
			const loan = await asMember(request, BORROWER.id, "/v1/loans", {
				copyId: copy.body.id,
			});
			await asMember(request, OWNER.id, `/v1/loans/${loan.body.id}/accept`, {});
			// A time both agreed, long gone.
			const handoff = `01J0HANDOFF${String(Date.now()).slice(-13)}${locale === "en" ? "E" : "H"}X`;
			await sql(
				`INSERT OR REPLACE INTO handoffs (id, loan_id, direction, day, period, proposed_by, status, code, created_at, agreed_at)
				 VALUES ('${handoff}', '${loan.body.id}', 'out', '2026-01-05', 'morning', '${OWNER.id}', 'agreed', 'ABC123', unixepoch(), unixepoch())`,
			);

			await openLoan(page, loan.body.id);
			await page.getByRole("button", { name: t.theyDidntCome }).click();
			await expect(page.getByText(t.missedFiled)).toBeVisible();
			await expect(
				page.getByRole("button", { name: t.theyDidntCome }),
			).toHaveCount(0);
			await asMember(
				request,
				BORROWER.id,
				`/v1/loans/${loan.body.id}/cancel`,
				{},
			);
		});
	});
}
