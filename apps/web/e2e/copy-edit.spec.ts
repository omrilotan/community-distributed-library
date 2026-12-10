import { expect, test } from "@playwright/test";
import { BORROWER, CORE, asMember } from "./library.ts";

/**
 * Editing your own copy: a long form, so its one Save is the same bar as the
 * profile's, wide and stuck to the bottom of the screen, never a small button
 * at the end of the page.
 */
test.describe("editing your own copy", () => {
	let copyId: string;

	test.beforeAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		const copy = await asMember(request, BORROWER.id, "/v1/copies", {
			manual: { title: `Edit Test ${Date.now()}`, authors: ["A Tester"] },
		});
		copyId = copy.body.id;
		await request.dispose();
	});

	test.afterAll(async ({ playwright }) => {
		const request = await playwright.request.newContext();
		await request.fetch(`${CORE}/v1/copies/${copyId}`, {
			method: "DELETE",
			headers: { "X-Member-Id": BORROWER.id },
		});
		await request.dispose();
	});

	test("Save is in view from the top, as wide as the form", async ({
		page,
	}) => {
		await page.goto(`/shelf/${copyId}`);
		const save = page.locator("#copy-edit .save-bar button[type=submit]");
		await expect(save).toHaveCount(1);
		await expect(save).toBeInViewport();
		const [form, button] = await Promise.all([
			page.locator("#copy-edit").boundingBox(),
			save.boundingBox(),
		]);
		expect(button!.width).toBeGreaterThan(form!.width * 0.9);

		await page.locator("#note").fill("Spine a little loose");
		await save.click();
		await expect(page.getByText("Saved.")).toBeVisible();
	});
});
