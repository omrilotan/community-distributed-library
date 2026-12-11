import { expect, test } from "@playwright/test";

/**
 * The error page is drawn in the browser, and no words ship there: the server
 * leaves them on <html>, in the page's language, for the day they are needed.
 */
const WORDS = {
	en: {
		title: "The library is not answering",
		hint: "Something on our side failed. Your sign-in is fine; try again in a moment.",
		again: "Try again",
		home: "Front page",
	},
	he: {
		title: "הספרייה לא עונה כרגע",
		hint: "משהו אצלנו נפל. הכניסה שלכם בסדר; נסו שוב בעוד רגע.",
		again: "לנסות שוב",
		home: "לעמוד הראשי",
	},
};

for (const [language, words] of Object.entries(WORDS)) {
	test(`every page carries the error page's words, ${language}`, async ({
		page,
	}) => {
		await page.goto(`/about?lang=${language}`);
		const html = page.locator("html");
		await expect(html).toHaveAttribute("data-error-title", words.title);
		await expect(html).toHaveAttribute("data-error-hint", words.hint);
		await expect(html).toHaveAttribute("data-error-again", words.again);
		await expect(html).toHaveAttribute("data-error-home", words.home);
	});
}
