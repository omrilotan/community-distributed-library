import { expect, test } from "vitest";
import {
	LIBRARY_TYPES,
	ThingDetails,
	TRAITS,
	traits,
} from "./library-types.ts";

test("every type of library has its traits, and no other type has any", () => {
	expect(Object.keys(TRAITS).sort()).toEqual([...LIBRARY_TYPES].sort());
	for (const type of LIBRARY_TYPES) expect(traits(type)).toBe(TRAITS[type]);
});

test("every type answers the same questions", () => {
	const [first, ...rest] = LIBRARY_TYPES.map((type) =>
		Object.keys(traits(type)).sort(),
	);
	for (const keys of rest) expect(keys).toEqual(first);
});

test("a type shows at least one photo of an item", () => {
	for (const type of LIBRARY_TYPES) {
		expect(traits(type).photos.most).toBeGreaterThanOrEqual(1);
		expect(traits(type).photos.aspect).toBeGreaterThan(0);
	}
});

test("a thing's details take the fields there are, and no others", () => {
	expect(ThingDetails.parse({ brand: " Bosch ", care: "dry it" })).toEqual({
		brand: "Bosch",
		care: "dry it",
	});
	expect(ThingDetails.safeParse({ colour: "red" }).success).toBe(false);
	expect(ThingDetails.safeParse({ brand: "  " }).success).toBe(false);
});

test("a thing's link is a web address and nothing else", () => {
	expect(
		ThingDetails.safeParse({ link: "https://example.org/drill" }).success,
	).toBe(true);
	for (const link of ["javascript:alert(1)", "ftp://example.org", "drill"])
		expect(ThingDetails.safeParse({ link }).success, link).toBe(false);
});
