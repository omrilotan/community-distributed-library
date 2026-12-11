import { cookies } from "next/headers";
import { pages, strings, type Locale } from "../../lib/i18n.ts";
import { PageHead } from "../ui.tsx";
import { contactAddress } from "../../lib/operator.ts";
import { libraryWords } from "../../lib/library.ts";
import { libraryType } from "../../lib/library-type.ts";
import { forThings } from "../../lib/legal-things.ts";
import { titled } from "../../lib/page-title.ts";

export const generateMetadata = titled((t) => t.terms);

/** Decision 0009: peer-to-peer, plain language, no liability taken on. */
export default async function TermsPage() {
	const locale = ((await cookies()).get("locale")?.value ?? "en") as Locale;
	const t = strings(locale);
	const contact = contactAddress();
	const { name } = await libraryWords(locale);
	const page = pages(locale).terms;
	const written = page.sections({ library: name, contact });
	// A library of things says the same of things (lib/legal-things.ts).
	const sections =
		libraryType() === "things"
			? written.map(([heading, body]) => [
					forThings(page.things, heading),
					forThings(page.things, body),
				])
			: written;
	return (
		<main className="narrow" style={{ maxInlineSize: "40rem" }}>
			<PageHead title={t.terms} />
			{sections.map(([heading, body]) => (
				<section key={heading}>
					<h2>{heading}</h2>
					<p>{body}</p>
				</section>
			))}
			<p>
				<a href="/privacy">{t.privacy}</a>
			</p>
			<p className="muted">{t.termsVersion}</p>
		</main>
	);
}
