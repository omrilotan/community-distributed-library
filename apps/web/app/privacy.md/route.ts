import { pages, strings } from "../../lib/i18n.ts";
import { legalSections } from "../../lib/legal-things.ts";
import { answered, library, libraryWords } from "../../lib/library.ts";
import { contactAddress } from "../../lib/operator.ts";
import {
	legalMarkdown,
	markdownResponse,
	plain,
} from "../../lib/page-markdown.ts";
import { appBase } from "../../lib/site.ts";

/**
 * The privacy page as Markdown, for an agent: the same text, in English. A
 * request for /privacy that prefers Markdown is answered with this
 * (lib/markdown.ts).
 */
export async function GET(): Promise<Response> {
	// The library first: it says whether the words are of books or of things.
	const info = await library();
	// Core did not say which library this is: the Worker answers for it
	// (lib/markdown.ts), and nobody keeps a text with no name on it.
	if (!answered(info)) return markdownResponse("", { status: 503 });
	const { name } = await libraryWords("en");
	const t = strings("en");
	const site = appBase().replace(/\/$/, "");
	return markdownResponse(
		legalMarkdown({
			title: t.privacy,
			name,
			sections: legalSections(
				pages("en").privacy,
				// The name as plain text, where the page's own sentences say it.
				{ library: plain(name), contact: contactAddress() },
				info.type,
			),
			version: t.privacyVersion,
			other: { label: t.terms, href: `${site}/terms.md` },
		}),
		{ seconds: 3600 },
	);
}
