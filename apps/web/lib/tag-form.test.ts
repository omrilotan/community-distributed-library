import { describe, expect, it } from "vitest";
import { labelField, labelsFrom } from "./tag-form.ts";

const form = (fields: Record<string, string>) => {
	const data = new FormData();
	for (const [name, value] of Object.entries(fields)) data.set(name, value);
	return data;
};

describe("a moderator's label fields", () => {
	it("are named after the language each is written in", () => {
		expect(labelField("label", "en")).toBe("label-en");
		expect(labelField("namespaceLabel", "he")).toBe("namespaceLabel-he");
	});

	it("are read one per language, an empty one left out", () => {
		expect(
			labelsFrom(
				form({ "label-en": " Poems ", "label-he": "", value: "poems" }),
				"label",
			),
		).toEqual({ en: "Poems" });
		expect(
			labelsFrom(
				form({ "namespaceLabel-he": "סוג", "label-en": "Poems" }),
				"namespaceLabel",
			),
		).toEqual({ he: "סוג" });
	});

	it("leave out a language this build does not have", () => {
		expect(
			labelsFrom(form({ "label-xx": "Nowhere", "label-en": "Poems" }), "label"),
		).toEqual({ en: "Poems" });
	});

	it("read nothing as nothing", () => {
		expect(labelsFrom(form({ value: "poems" }), "label")).toEqual({});
	});
});
