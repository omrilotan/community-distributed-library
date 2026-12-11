/**
 * Whether a request's Accept header names text/markdown, and likes it at
 * least as much as HTML. A browser never names it, so it always gets HTML; an
 * agent that asks for Markdown first, or only, gets Markdown.
 *
 * One rule for the project's website and for every library. This file is
 * read as it is by Node (the website's tests) and by the Workers' bundler, so
 * it imports nothing.
 */
export function prefersMarkdown(accept: string): boolean {
	let markdown = 0;
	let html = 0;
	let rank = -1;
	for (const part of accept.split(",")) {
		const [type = "", ...params] = part.trim().toLowerCase().split(";");
		const q = params
			.map((param) => /^\s*q=([\d.]+)\s*$/.exec(param)?.[1])
			.find(Boolean);
		const weight = q === undefined ? 1 : Number(q);
		const named = type.trim();
		if (named === "text/markdown") markdown = weight;
		// The most specific of text/html, text/* and */* is what HTML is worth.
		const specific = ["*/*", "text/*", "text/html"].indexOf(named);
		if (specific > rank) {
			rank = specific;
			html = weight;
		}
	}
	return markdown > 0 && markdown >= html;
}
