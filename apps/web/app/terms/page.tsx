import { cookies } from "next/headers";
import { pages, strings, type Locale } from "../../lib/i18n.ts";
import { PageHead } from "../ui.tsx";
import { contactAddress } from "../../lib/operator.ts";
import { libraryWords } from "../../lib/library.ts";
import { libraryType } from "../../lib/library-type.ts";
import { legalSections } from "../../lib/legal-things.ts";
import { titled } from "../../lib/page-title.ts";

export const generateMetadata = titled((t) => t.terms);

/** Decision 0009: peer-to-peer, plain language, no liability taken on. */
export default async function TermsPage() {
	const locale = ((await cookies()).get("locale")?.value ?? "en") as Locale;
	const t = strings(locale);
	const contact = contactAddress();
	const { name } = await libraryWords(locale);
	// A library of things says the same of things (lib/legal-things.ts).
	const sections = legalSections(
		pages(locale).terms,
		{ library: name, contact },
		libraryType(),
	);
	return (
		<main className="narrow" style={{ maxInlineSize: "40rem" }}>
			<PageHead title={t.terms} />
			{sections.map(([heading, paragraphs]) => (
				<section key={heading}>
					<h2>{heading}</h2>
					{paragraphs.map((paragraph) => (
						<p key={paragraph}>{paragraph}</p>
					))}
				</section>
			))}
			<p>
				<a href="/privacy">{t.privacy}</a>
			</p>
			<p className="muted">{t.termsVersion}</p>
		</main>
	);
}
