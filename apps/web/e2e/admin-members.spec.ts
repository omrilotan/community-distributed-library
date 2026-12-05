import { expect, test } from "@playwright/test";
import { BORROWER, OWNER, asMember } from "./library.ts";

/**
 * The members list keeps to who is who; what can be done to a member sits
 * behind one button per row. The signed-in browser is the borrower, made the
 * library's admin for this file so every action is on offer.
 */
test.describe("the members list", () => {
	test.beforeAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		await asMember(request, OWNER.id, `/v1/admin/members/${BORROWER.id}/role`, {
			role: "admin",
		});
		await request.dispose();
	});

	test.afterAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		await asMember(request, OWNER.id, `/v1/admin/members/${BORROWER.id}/role`, {
			role: "member",
		});
		await request.dispose();
	});

	test("leaves email and area to the member's own page", async ({ page }) => {
		await page.goto("/admin/members");
		const headings = await page.locator("thead th").allInnerTexts();
		expect(headings.join(" ")).not.toMatch(/Email|Area|אימייל|אזור/);
		await expect(page.locator("tbody")).not.toContainText("@example.com");
	});

	test("lists the most recently seen first", async ({ page }) => {
		await page.goto("/admin/members");
		// Each row's last visit, or null for someone never seen.
		const seen = await page
			.locator("tbody tr")
			.evaluateAll((rows) =>
				rows.map(
					(row) => row.querySelector("time")?.getAttribute("datetime") ?? null,
				),
			);
		expect(seen[0]).not.toBeNull();
		const dated = seen.filter((at) => at !== null);
		// Newest first, and the never-seen after everyone who was.
		expect(seen.slice(0, dated.length)).toEqual(dated);
		expect(dated).toEqual([...dated].sort().reverse());
		await expect(page.locator("thead th").nth(4)).toHaveAttribute(
			"aria-sort",
			"descending",
		);
	});

	test("sorts by a column from its heading, and back the other way", async ({
		page,
	}) => {
		await page.goto("/admin/members");
		const name = page.locator("thead th").first();
		await name.getByRole("link").click();
		await expect(name).toHaveAttribute("aria-sort", "ascending");
		await expect(page.locator("thead th").nth(4)).not.toHaveAttribute(
			"aria-sort",
			/./,
		);
		const names = () => page.locator("tbody tr td:first-child").allInnerTexts();
		const up = await names();
		expect(up).toEqual([...up].sort((a, b) => a.localeCompare(b)));
		await name.getByRole("link").click();
		await expect(name).toHaveAttribute("aria-sort", "descending");
		expect(await names()).toEqual([...up].reverse());
	});

	test("puts a member's actions behind one button", async ({ page }) => {
		await page.goto("/admin/members");
		const row = page.locator("tbody tr", {
			has: page.locator(`a[href="/admin/members/${OWNER.id}"]`),
		});
		const actions = row.locator(".row-menu");
		await expect(actions).toBeHidden();
		await row.locator(".row-menu-button").click();
		await expect(actions).toBeVisible();
		await expect(actions.locator("button")).toHaveText([
			/Remove admin|הסרת/,
			/Suspend|השעיה/,
		]);
		await page.keyboard.press("Escape");
		await expect(actions).toBeHidden();
	});
});

test.describe("the members list on a phone", () => {
	test.beforeAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		await asMember(request, OWNER.id, `/v1/admin/members/${BORROWER.id}/role`, {
			role: "admin",
		});
		await request.dispose();
	});

	test.afterAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		await asMember(request, OWNER.id, `/v1/admin/members/${BORROWER.id}/role`, {
			role: "member",
		});
		await request.dispose();
	});

	for (const locale of ["en", "he"]) {
		test(`scrolls the table, not the page (${locale})`, async ({
			page,
			context,
			baseURL,
		}) => {
			await context.addCookies([
				{ name: "locale", value: locale, url: baseURL! },
			]);
			await page.goto("/admin/members");
			// Phone text set large (Android's font size), so the table is wider
			// than the screen and has to scroll on its own.
			await page.addStyleTag({ content: "html { font-size: 130%; }" });
			await expect(page.locator("tbody tr").first()).toBeVisible();
			const wide = await page.evaluate(() => ({
				page: document.documentElement.scrollWidth,
				view: document.documentElement.clientWidth,
			}));
			expect(wide.page).toBeLessThanOrEqual(wide.view);
		});
	}
});
