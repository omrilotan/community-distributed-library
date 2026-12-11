import type { Web } from "./web.ts";

/**
 * What a library of things says differently: the same keys as web.ts, said of
 * tools, gear and whatever else neighbours lend rather than books. A key
 * missing here keeps its book wording.
 */
export const things = {} satisfies Partial<Web>;

/** The keys a complete language says of things too. */
export type Things = {
	[K in keyof typeof things]: K extends keyof Web ? Web[K] : never;
};
