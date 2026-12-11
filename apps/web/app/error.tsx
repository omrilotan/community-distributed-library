"use client";

import { useEffect, useState } from "react";

/**
 * The last resort: what the page says when even the layout, which carries
 * the words in the reader's language, did not get drawn. The same words as
 * the English error page in @cdl/languages (a test holds the two together).
 */
const ENGLISH = {
	title: "The library is not answering",
	hint: "Something on our side failed. Your sign-in is fine; try again in a moment.",
	again: "Try again",
	home: "Front page",
};

/**
 * Something on our side failed while making the page. Said plainly, in the
 * page's language, with a way to try again. The member's sign-in is not in
 * question here; only 401 sends anyone to the door.
 *
 * This runs in the browser, where no language's words are shipped: the layout
 * leaves these four on <html> (data-error-*), in the reader's language.
 */
export default function ErrorPage({ reset }: { reset: () => void }) {
	const [t, setT] = useState(ENGLISH);
	useEffect(() => {
		const said = document.documentElement.dataset;
		setT({
			title: said.errorTitle ?? ENGLISH.title,
			hint: said.errorHint ?? ENGLISH.hint,
			again: said.errorAgain ?? ENGLISH.again,
			home: said.errorHome ?? ENGLISH.home,
		});
	}, []);
	return (
		<main className="narrow" style={{ maxInlineSize: "32rem" }}>
			<h1>{t.title}</h1>
			<p className="muted">{t.hint}</p>
			<p className="actions">
				<button type="button" onClick={() => reset()}>
					{t.again}
				</button>
				<a className="btn secondary" href="/">
					{t.home}
				</a>
			</p>
		</main>
	);
}
