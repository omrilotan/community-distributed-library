import { expect, test, type Page } from "@playwright/test";
import { BORROWER, CORE, asMember } from "./library.ts";

/**
 * Adding a book: the same cards as editing one, and the same lending
 * question, so a book can be given away from the start.
 */
test.describe("adding a book", () => {
	const added: string[] = [];

	test.afterAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		for (const id of added)
			await request.fetch(`${CORE}/v1/copies/${id}`, {
				method: "DELETE",
				headers: { "X-Member-Id": BORROWER.id },
			});
		await request.dispose();
	});

	/** Fill the two required fields and save; the new copy's detail. */
	async function add(page: Page, title: string) {
		await page.locator("#title").fill(title);
		await page.locator("#authors").fill("A Tester");
		await page.locator("form[action='/api/copies'] .save-bar button").click();
		await expect(page).toHaveURL(/added=/);
		const shelf = await asMember(page.request, BORROWER.id, "/v1/me/shelf");
		const mine = shelf.body.copies.find(
			(copy: { title: string }) => copy.title === title,
		);
		expect(mine).toBeTruthy();
		added.push(mine.id);
		return (await asMember(page.request, BORROWER.id, `/v1/copies/${mine.id}`))
			.body;
	}

	test("groups the form under The book and Lending", async ({ page }) => {
		await page.goto("/shelf/add");
		await expect(
			page.locator("form[action='/api/copies'] .form-card > h2"),
		).toHaveText(["The book", "Lending"]);
		await expect(page.getByLabel(/^Lend it/)).toBeChecked();
	});

	test("a book can be given away from the start", async ({ page }) => {
		await page.goto("/shelf/add");
		await expect(page.locator("html")).toHaveAttribute("data-form-guard", "on");
		await page.getByLabel(/^Give it away/).check();
		const copy = await add(page, `Gift From Start ${Date.now()}`);
		expect(copy).toMatchObject({ lending: "lendable", giveAway: true });
	});

	test("a loan length and a note are saved with it", async ({ page }) => {
		await page.goto("/shelf/add");
		await expect(page.locator("html")).toHaveAttribute("data-form-guard", "on");
		await page
			.locator("details.fold-row", { hasText: "Loan length" })
			.locator("summary")
			.click();
		await page.locator("#loanDays").fill("10");
		await page
			.locator("details.fold-row", { hasText: "Note for borrowers" })
			.locator("summary")
			.click();
		await page.locator("#note").fill("Signed copy");
		const copy = await add(page, `Lent Ten ${Date.now()}`);
		expect(copy).toMatchObject({
			lending: "lendable",
			giveAway: false,
			loanDays: 10,
			note: "Signed copy",
		});
	});

	test("labels that are buttons keep their size inside a card", async ({
		page,
	}) => {
		await page.goto("/shelf/add");
		const cover = page.locator("label.picker-choose");
		expect((await cover.boundingBox())!.height).toBeGreaterThanOrEqual(36);
	});
});
