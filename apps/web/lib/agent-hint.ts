import type { LibraryType } from "@cdl/contracts";

/** Plain text, or something a script calls, set as code. */
export type HintPart = string | { code: string };

/**
 * The line for AI assistants at the bottom of a member's pages. Some
 * assistants in the browser only read the page (its text, a screenshot, a
 * script runner) and never get WebMCP tools as tools; one that checked only
 * the older navigator.modelContext concluded there were none. So the page
 * says they are there and how to reach them, in English whatever the page's
 * language. What each tool does, and that changes need the member's yes,
 * the tools' own descriptions say (getTools()).
 */
export function agentHint(_type: LibraryType): HintPart[] {
	return [
		"For AI assistants: this page offers WebMCP tools. List: ",
		{ code: "await document.modelContext.getTools()" },
		". Run: ",
		{ code: "await window.cdlTools.run(name, input)" },
		".",
	];
}

/** The line as one string: for llms.txt, and for tests. */
export const hintText = (type: LibraryType) =>
	agentHint(type)
		.map((part) => (typeof part === "string" ? part : part.code))
		.join("");
