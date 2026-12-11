import { expect, test } from "vitest";
import {
	Accent,
	accentTokens,
	contrast,
	HOUSE_ACCENT,
	SUGGESTED_ACCENTS,
} from "./accent.ts";

test("a colour is six hex digits, kept in small letters", () => {
	expect(Accent.parse("#0B7361")).toBe("#0b7361");
	for (const colour of ["0b7361", "#0b736", "#0b73611", "green", "#0b736g"])
		expect(Accent.safeParse(colour).success, colour).toBe(false);
});

test("the first colour offered is the house's own, and the only one that is", () => {
	expect(SUGGESTED_ACCENTS.map((colour) => "house" in colour)).toEqual([
		true,
		...SUGGESTED_ACCENTS.slice(1).map(() => false),
	]);
	expect(Accent.safeParse(HOUSE_ACCENT).success).toBe(true);
});

test("contrast is the same either way round, from 1 to 21", () => {
	expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
	expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
	expect(contrast("#0b7361", "#0b7361")).toBeCloseTo(1, 5);
});

test("any colour comes out readable on the page, light and dark", () => {
	for (const hex of [
		...SUGGESTED_ACCENTS.map((colour) => colour.hex),
		"#ffff99",
		"#000000",
		"#ffffff",
	]) {
		const { light, dark } = accentTokens(hex);
		expect(contrast(light.accent, "#f5f7f6"), hex).toBeGreaterThanOrEqual(4.5);
		expect(contrast(dark.accent, "#131817"), hex).toBeGreaterThanOrEqual(4.5);
		expect(contrast(light.accentInk, light.accent), hex).toBeGreaterThanOrEqual(
			4.5,
		);
	}
});
