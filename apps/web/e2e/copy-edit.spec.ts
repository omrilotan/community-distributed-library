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

		await page
			.locator("details.fold-row", { hasText: "Note for borrowers" })
			.locator("summary")
			.click();
		await page.locator("#note").fill("Spine a little loose");
		await save.click();
		await expect(page.getByText("Saved.")).toBeVisible();
	});

	test("groups the form under The book and Lending", async ({ page }) => {
		await page.goto(`/shelf/${copyId}`);
		await expect(page.locator("#copy-edit .form-card > h2")).toHaveText([
			"The book",
			"Lending",
		]);
	});

	test("every choice and switch is a big target", async ({ page }) => {
		await page.goto(`/shelf/${copyId}`);
		const targets = page.locator(
			"#copy-edit :is(.choice-rows label, .choice-buttons label, .switch-row)",
		);
		await expect(targets).not.toHaveCount(0);
		for (const target of await targets.all()) {
			if (!(await target.isVisible())) continue;
			expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
		}
	});

	test("folds show their value and open in place", async ({ page }) => {
		await page.goto(`/shelf/${copyId}`);
		const note = page.locator("details.fold-row", {
			hasText: "Note for borrowers",
		});
		// Shows the note, or None: an earlier test may have saved one.
		const saved = await page.locator("#note").inputValue();
		await expect(note.locator(".fold-value")).toHaveText(saved || "None");
		await expect(page.locator("#note")).toBeHidden();
		await note.locator("summary").click();
		await expect(page.locator("#note")).toBeVisible();
	});

	test("a wrong value in a closed fold opens it", async ({ page }) => {
		await page.goto(`/shelf/${copyId}`);
		await expect(page.locator("html")).toHaveAttribute("data-form-guard", "on");
		await page
			.locator("#loanDays")
			.evaluate((field: HTMLInputElement) => (field.value = "500"));
		await page.locator("#copy-edit .save-bar button").click();
		await expect(page.locator("#loanDays")).toBeVisible();
	});

	test("loan length and passing on show only for Lend it", async ({ page }) => {
		await page.goto(`/shelf/${copyId}`);
		await page.getByLabel(/^Lend it/).check();
		const passOn = page.getByRole("switch", {
			name: "May pass straight to the next reader",
		});
		const length = page.locator("details.fold-row", { hasText: "Loan length" });
		await expect(passOn).toBeAttached();
		await expect(page.locator(".switch-row")).toBeVisible();
		await expect(length).toBeVisible();
		await page.getByLabel(/^Give it away/).check();
		await expect(page.locator(".switch-row")).toBeHidden();
		await expect(length).toBeHidden();
		await page.getByLabel(/^Not for now/).check();
		await expect(page.locator(".switch-row")).toBeHidden();
	});

	test("a paused gift stays a gift", async ({ page, playwright }) => {
		const request = await playwright.request.newContext();
		const set = await request.fetch(`${CORE}/v1/copies/${copyId}`, {
			method: "PATCH",
			headers: {
				"X-Member-Id": BORROWER.id,
				"content-type": "application/json",
			},
			data: { giveAway: true, lending: "paused" },
		});
		expect(set.status()).toBe(204);
		await page.goto(`/shelf/${copyId}`);
		await expect(page.getByLabel(/^Not for now/)).toBeChecked();
		await page.locator("#copy-edit .save-bar button").click();
		await expect(page.getByText("Saved.")).toBeVisible();
		const after = await asMember(request, BORROWER.id, `/v1/copies/${copyId}`);
		expect(after.body).toMatchObject({ lending: "paused", giveAway: true });
		await request.fetch(`${CORE}/v1/copies/${copyId}`, {
			method: "PATCH",
			headers: {
				"X-Member-Id": BORROWER.id,
				"content-type": "application/json",
			},
			data: { giveAway: false, lending: "lendable" },
		});
		await request.dispose();
	});

	test("the switch's knob moves to the end of the line, in either language", async ({
		page,
	}) => {
		const knobAt = async (locale: string) => {
			await page.context().addCookies([
				{
					name: "locale",
					value: locale,
					url: process.env.WEB_URL ?? "http://localhost:3000",
				},
			]);
			await page.goto(`/shelf/${copyId}`);
			await page
				.locator("input[name=lending][value=lendable]")
				.check({ force: true });
			const row = page.locator(".switch-row");
			if (!(await row.locator("input").isChecked())) await row.click();
			await expect(row.locator("input")).toBeChecked();
			const [knob, box] = await Promise.all([
				row.evaluate((element) => {
					const style = getComputedStyle(element, "::before");
					return {
						left: parseFloat(style.left),
						width: parseFloat(style.width),
					};
				}),
				row.boundingBox(),
			]);
			return knob.left + knob.width / 2 > box!.width / 2 ? "right" : "left";
		};
		expect(await knobAt("en")).toBe("right");
		expect(await knobAt("he")).toBe("left");
		await page.context().clearCookies({ name: "locale" });
	});

	test("a wrong loan length hidden by another choice does not stop the save", async ({
		page,
	}) => {
		await page.goto(`/shelf/${copyId}`);
		await expect(page.locator("html")).toHaveAttribute("data-form-guard", "on");
		await page.getByLabel(/^Lend it/).check();
		await page
			.locator("#loanDays")
			.evaluate((field: HTMLInputElement) => (field.value = "500"));
		await page.getByLabel(/^Not for now/).check();
		await page.locator("#copy-edit .save-bar button").click();
		await expect(page.getByText("Saved.")).toBeVisible();
		await page.getByLabel(/^Lend it/).check();
		await page.locator("#copy-edit .save-bar button").click();
		await expect(page.getByText("Saved.")).toBeVisible();
	});

	test("a fold shows what was just typed into it", async ({ page }) => {
		await page.goto(`/shelf/${copyId}`);
		await expect(page.locator("html")).toHaveAttribute("data-form-guard", "on");
		const note = page.locator("details.fold-row", {
			hasText: "Note for borrowers",
		});
		await note.locator("summary").click();
		await page.locator("#note").fill("Coffee stain on page 3");
		await expect(note.locator(".fold-value")).toHaveText(
			"Coffee stain on page 3",
		);
		const tags = page.locator("details.fold-row", { hasText: "Tags" });
		await tags.locator("summary").click();
		const chip = tags.locator("label.chip-check").first();
		const wasChecked = await chip.locator("input").isChecked();
		await chip.click();
		const label = (await chip.innerText()).replace("✓", "").trim();
		if (wasChecked)
			await expect(tags.locator(".fold-value")).not.toContainText(label);
		else await expect(tags.locator(".fold-value")).toContainText(label);
	});
});
