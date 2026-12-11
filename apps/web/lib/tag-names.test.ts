import { describe, expect, it } from "vitest";
import { named } from "./tag-names.ts";

const vocabulary = {
	namespaces: [
		{ id: "genre", labels: { en: "Genre", he: "ז׳אנר" }, builtin: true },
		{ id: "mood", labels: { en: "Mood" }, builtin: false },
	],
	tags: [
		{
			slug: "genre:poetry",
			namespace: "genre",
			value: "poetry",
			labels: { en: "Poems" },
			builtin: true,
			works: 2,
		},
		{
			slug: "mood:quiet",
			namespace: "mood",
			value: "quiet",
			labels: { he: "שקט" },
			builtin: false,
			works: 0,
		},
	],
};
const labels = (locale: string, opensIn: string) => {
	const said = named(vocabulary, locale, opensIn);
	return [...said.namespaces, ...said.tags].map((one) => one.label);
};

describe("what a tag is called on a page", () => {
	it("is its label in the reader's language, else the name that language gives a tag every library starts with", () => {
		expect(labels("he", "en")).toEqual(["ז׳אנר", "Mood", "שירה", "שקט"]);
	});

	it("is the library's language, then English, then whatever there is", () => {
		expect(labels("en", "he")).toEqual(["Genre", "Mood", "Poems", "שקט"]);
	});

	it("keeps everything else about the tag, its labels too", () => {
		const said = named(vocabulary, "en", "en");
		expect(said.tags[0]).toEqual({ ...vocabulary.tags[0], label: "Poems" });
		expect(said.namespaces[1]).toEqual({
			...vocabulary.namespaces[1],
			label: "Mood",
		});
	});
});
