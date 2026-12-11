import { expect, test } from "vitest";
import {
	groupTags,
	leavesQueue,
	MAX_FILTER_TAGS,
	missingGroup,
	namespaceOf,
	parseTags,
	slugify,
	Tag,
	taggingOnly,
	TagLabelsInput,
} from "./tags.ts";

test("a tag is a group and a value, in small Latin letters", () => {
	for (const tag of ["genre:poetry", "language:he", "a:1"])
		expect(Tag.safeParse(tag).success, tag).toBe(true);
	for (const tag of [
		"genre",
		"Genre:poetry",
		"genre:",
		":poetry",
		"genre:po etry",
	])
		expect(Tag.safeParse(tag).success, tag).toBe(false);
});

test("a tag's group is what stands before the colon", () => {
	expect(namespaceOf("genre:poetry")).toBe("genre");
	expect(namespaceOf("genre")).toBe("genre");
});

test("tags in an address are read once each, and a broken one is dropped", () => {
	expect(parseTags("genre:poetry, language:he,genre:poetry,<script>")).toEqual([
		"genre:poetry",
		"language:he",
	]);
	expect(parseTags(undefined)).toEqual([]);
	expect(parseTags("")).toEqual([]);
});

test("an address filters by no more tags than the query can carry", () => {
	const many = Array.from({ length: 50 }, (_, index) => `genre:g${index}`);
	expect(parseTags(many.join(","))).toHaveLength(MAX_FILTER_TAGS);
});

test("tags are grouped in the order they came", () => {
	expect([
		...groupTags(["genre:poetry", "language:he", "genre:fiction"]),
	]).toEqual([
		["genre", ["genre:poetry", "genre:fiction"]],
		["language", ["language:he"]],
	]);
});

test("a Latin label becomes a slug, and another script becomes none", () => {
	expect(slugify("  Science Fiction! ")).toBe("science-fiction");
	expect(slugify("Café")).toBe("cafe");
	expect(slugify("שירה")).toBe("");
	expect(slugify("x".repeat(300))).toHaveLength(40);
});

test("a tagging queue nobody knows is the untagged one", () => {
	expect(taggingOnly("all")).toBe("all");
	expect(taggingOnly("missing:audience")).toBe("missing:audience");
	for (const raw of ["everything", "missing:", "missing:Audience", 7, null])
		expect(taggingOnly(raw), String(raw)).toBe("untagged");
});

test("a queue for one group knows its group", () => {
	expect(missingGroup("missing:audience")).toBe("audience");
	expect(missingGroup("untagged")).toBeNull();
	expect(missingGroup("all")).toBeNull();
});

test("a book leaves a queue once it has what the queue looks for", () => {
	expect(leavesQueue("missing:audience", ["audience:children"])).toBe(true);
	expect(leavesQueue("missing:audience", ["genre:poetry"])).toBe(false);
	expect(leavesQueue("untagged", ["language:he"])).toBe(false);
	expect(leavesQueue("untagged", ["language:he", "genre:poetry"])).toBe(true);
	expect(leavesQueue("all", ["genre:poetry"])).toBe(false);
});

test("a moderator's labels are in a language built here, and at least one", () => {
	expect(TagLabelsInput.safeParse({ he: "שירה" }).success).toBe(true);
	expect(TagLabelsInput.safeParse({ en: "Poetry", he: "שירה" }).success).toBe(
		true,
	);
	expect(TagLabelsInput.safeParse({}).success).toBe(false);
	expect(TagLabelsInput.safeParse({ zz: "Poetry" }).success).toBe(false);
	expect(TagLabelsInput.safeParse({ en: "" }).success).toBe(false);
});
