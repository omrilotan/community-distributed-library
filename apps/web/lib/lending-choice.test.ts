import { describe, expect, it } from "vitest";
import { currentChoice, lendingFields } from "./lending-choice.ts";

describe("currentChoice", () => {
	it("is a gift when lendable and given away", () =>
		expect(currentChoice({ lending: "lendable", giveAway: true })).toBe(
			"gift",
		));
	it("is the lending value otherwise", () => {
		expect(currentChoice({ lending: "lendable", giveAway: false })).toBe(
			"lendable",
		);
		expect(currentChoice({ lending: "paused", giveAway: true })).toBe("paused");
		expect(currentChoice({ lending: "reference", giveAway: true })).toBe(
			"reference",
		);
	});
});

describe("lendingFields", () => {
	it("sends nothing when nothing was picked (a locked copy)", () =>
		expect(lendingFields(null, "lendable")).toEqual({}));
	it("sends nothing for an unknown value", () =>
		expect(lendingFields("borrowed", "lendable")).toEqual({}));
	it("turns a gift back into a plain loan without resending lending", () =>
		expect(lendingFields("lendable", "gift")).toEqual({ giveAway: false }));
	it("makes a lendable copy a gift without resending lending", () =>
		expect(lendingFields("gift", "lendable")).toEqual({ giveAway: true }));
	it("pauses a gift and keeps it a gift", () =>
		expect(lendingFields("paused", "gift")).toEqual({ lending: "paused" }));
	it("leaves an unchanged paused gift alone", () =>
		expect(lendingFields("paused", "paused")).toEqual({}));
	it("resumes a paused copy as a gift", () =>
		expect(lendingFields("gift", "paused")).toEqual({
			lending: "lendable",
			giveAway: true,
		}));
	it("resumes a paused gift as a plain loan", () =>
		expect(lendingFields("lendable", "paused")).toEqual({
			lending: "lendable",
			giveAway: false,
		}));
	it("makes it reference only and leaves the gift flag", () =>
		expect(lendingFields("reference", "lendable")).toEqual({
			lending: "reference",
		}));
});
