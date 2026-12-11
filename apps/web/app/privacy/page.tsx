import { cookies } from "next/headers";
import { pages, strings, type Locale } from "../../lib/i18n.ts";
import { PageHead } from "../ui.tsx";
import { contactAddress } from "../../lib/operator.ts";
import { libraryWords } from "../../lib/library.ts";
import { libraryType } from "../../lib/library-type.ts";
import { forThings } from "../../lib/legal-things.ts";
import { titled } from "../../lib/page-title.ts";

export const generateMetadata = titled((t) => t.privacy);

/**
 * What the library holds about a member, who else ends up seeing it, and for
 * how long. Written from the tables rather than from a template: every line
 * here is something the code actually stores.
 */
export default async function PrivacyPage() {
	const locale = ((await cookies()).get("locale")?.value ?? "en") as Locale;
	const t = strings(locale);
	const contact = contactAddress();
	const { name } = await libraryWords(locale);
	const page = pages(locale).privacy;
	const written = page.sections({ library: name, contact });

	// A library of things says the same of things (lib/legal-things.ts);
	// a passage with no place there is left out.
	const sections: [string, string[]][] =
		libraryType() === "things"
			? written.map(([heading, paragraphs]) => [
					forThings(page.things, heading),
					paragraphs
						.map((paragraph) => forThings(page.things, paragraph))
						.filter(Boolean),
				])
			: written;
	return (
		<main className="narrow" style={{ maxInlineSize: "40rem" }}>
			<PageHead title={t.privacy} />
			{sections.map(([heading, paragraphs]) => (
				<section key={heading}>
					<h2>{heading}</h2>
					{paragraphs.map((paragraph) => (
						<p key={paragraph}>{paragraph}</p>
					))}
				</section>
			))}
			<p>
				<a href="/terms">{t.terms}</a>
			</p>
			<p className="muted">{t.privacyVersion}</p>
		</main>
	);
}
