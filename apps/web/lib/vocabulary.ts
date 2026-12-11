import { cache } from "react";
import { cookies } from "next/headers";
import type { Vocabulary } from "@cdl/contracts";
import { core } from "./core.ts";
import { library } from "./library.ts";
import { named, type Vocab } from "./tag-names.ts";

const EMPTY: Vocabulary = { namespaces: [], tags: [] };

/**
 * The tag vocabulary for the signed-in member, or nothing if the call fails,
 * each tag and group named for whoever is reading. Once per request, however
 * many parts of a page want it.
 */
export const vocabulary = cache(async (): Promise<Vocab> => {
	const [{ status, body }, info, jar] = await Promise.all([
		core<Vocabulary>("/v1/tags"),
		library(),
		cookies(),
	]);
	return named(
		status === 200 ? body : EMPTY,
		jar.get("locale")?.value ?? info.defaultLocale,
		info.defaultLocale,
	);
});
