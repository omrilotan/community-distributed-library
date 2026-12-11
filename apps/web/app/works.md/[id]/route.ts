import type { WorkCard } from "@cdl/contracts";
import { core } from "../../../lib/core.ts";
import { answered, library, libraryWords } from "../../../lib/library.ts";
import { links } from "../../../lib/markdown.ts";
import { cardMarkdown, markdownResponse } from "../../../lib/page-markdown.ts";
import { appBase } from "../../../lib/site.ts";

/**
 * A shared book or thing as Markdown, for an agent handed its address: the
 * public card a visitor who is not signed in sees, asked from core as
 * nobody. A request for /works/<id> that prefers Markdown is answered with
 * this (lib/markdown.ts).
 */
export async function GET(
	_request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const site = appBase().replace(/\/$/, "");
	const [info, words, card] = await Promise.all([
		library(),
		libraryWords("en"),
		core<WorkCard>(`/v1/works/${encodeURIComponent(id)}/card`, { token: null }),
	]);
	if (card.status === 404)
		return markdownResponse(
			`# No such page here\n\nNothing is at this address.\n\n${links(site)}`,
			{ status: 404 },
		);
	// Core could not say: the Worker answers for it (lib/markdown.ts).
	if (card.status !== 200 || !answered(info))
		return markdownResponse("", { status: 502 });
	return markdownResponse(
		cardMarkdown({ card: card.body, name: words.name, type: info.type, site }),
		{ seconds: 300 },
	);
}
