import type { LibraryType, Message } from "@cdl/contracts";
import { languages, type Words } from "@cdl/languages";

export interface Rendered {
	subject: string;
	text: string;
	html: string;
}

/**
 * Plain and short, in the reader's language (decision 0011). The words of
 * each message are the language's own (`emails.ts` in its folder under
 * packages/languages/src); this file is what a message is made of: which
 * fields it is given, the link, a sign-in code, the HTML around them.
 *
 * The website's tour builds its notifications with `render` too
 * (apps/landing/tour/strip.mjs), in plain Node: keep this file to syntax
 * that Node can run with its types stripped.
 */
export function render(message: Message): Rendered {
	const rendered = compose(message);
	// A subject is one header line, and a notification's title one line: a
	// name or title carrying a line break would have the email refused.
	return { ...rendered, subject: rendered.subject.replace(/\s+/g, " ").trim() };
}

/**
 * A day as the words' language writes it ("Monday, December 14"), from the
 * date a handoff is kept under. A date that is no day is left as it came:
 * the message matters more than how its day reads.
 */
function written(day: string, language: string): string {
	const date = new Date(`${day}T12:00:00Z`);
	if (Number.isNaN(date.getTime())) return day;
	return new Intl.DateTimeFormat(language, {
		weekday: "long",
		day: "numeric",
		month: "long",
		timeZone: "UTC",
	}).format(date);
}

const things = (message: { libraryType?: LibraryType | undefined }) =>
	message.libraryType === "things";

/**
 * Each message's words come with the language they are in: the reader's, or
 * English where that language has not translated this message. The email
 * says which (`lang`, direction), so it is never in two languages.
 */
function compose(message: Message): Rendered {
	const { locale } = message;
	switch (message.kind) {
		case "magic_link": {
			const { code, say } = languages.email(locale, message.kind);
			const words = say(message);
			return wrap(
				code,
				words,
				message.url,
				message.code ? { label: words.code, value: message.code } : undefined,
			);
		}
		case "invitation": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(
				code,
				say({ ...message, things: things(message) }),
				message.url,
			);
		}
		case "push_test": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(), message.url);
		}
		case "loan_request": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(
				code,
				say({ ...message, things: things(message) }),
				message.url,
			);
		}
		case "loan_decision": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "loan_message": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "loan_nudge": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "loan_reminder": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "librarian_digest": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "handoff": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(
				code,
				say({ ...message, day: written(message.day, code) }),
				message.url,
			);
		}
		case "waitlist_offer": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(
				code,
				say({ ...message, things: things(message) }),
				message.url,
			);
		}
		case "wishlist_available": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(
				code,
				say({ ...message, things: things(message) }),
				message.url,
			);
		}
		case "report": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "report_update": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "contact":
			return contact(message);
		case "copy_damage": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "ask": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
		case "loan_give": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(
				code,
				say({ ...message, things: things(message) }),
				message.url,
			);
		}
		case "shelf_return": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(
				code,
				say({ ...message, things: things(message) }),
				message.url,
			);
		}
		case "invite_joined": {
			const { code, say } = languages.email(locale, message.kind);
			return wrap(code, say(message), message.url);
		}
	}
}

/**
 * A message for whoever runs the library. It carries the words themselves
 * rather than a link, because the person reading it may have to answer by
 * hand, and a data request has a clock on it.
 */
function contact(message: Extract<Message, { kind: "contact" }>): Rendered {
	const { code, say } = languages.email(message.locale, message.kind);
	const who = message.fromName
		? `${message.fromName} <${message.fromEmail}>`
		: message.fromEmail;
	const { subject, tail } = say({ topic: message.topic, who });
	return {
		subject,
		text: `${message.body}\n\n\u2014 ${who}\n\n${tail}\n`,
		html: `<!doctype html><html lang="${code}" dir="${languages.meta(code).dir}"><body style="font-family:system-ui,sans-serif;line-height:1.5">
<p style="white-space:pre-wrap">${escape(message.body)}</p>
<p>\u2014 ${escape(who)}</p>
<p style="color:#555">${escape(tail)}</p>
</body></html>`,
	};
}

/** The words, their link between them, and the same as a small page. */
function wrap(
	/** The language the words are in. */
	code: string,
	{ subject, lead, tail }: Words,
	url: string,
	/** A sign-in code, shown under the link: four digits, a space, four. */
	typed?: { label: string; value: string },
): Rendered {
	const spaced = typed
		? `${typed.value.slice(0, 4)} ${typed.value.slice(4)}`
		: "";
	return {
		subject,
		text: `${lead}\n\n${url}\n\n${typed ? `${typed.label}\n\n${spaced}\n\n` : ""}${tail}\n`,
		html: `<!doctype html><html lang="${code}" dir="${languages.meta(code).dir}"><body style="font-family:system-ui,sans-serif;line-height:1.5">
<p>${escape(lead).replace(/\n/g, "<br>")}</p>
<p><a href="${escape(url)}">${escape(url)}</a></p>
${typed ? `<p>${escape(typed.label)}</p>\n<p dir="ltr" style="font-size:1.75em;font-weight:700;letter-spacing:0.1em">${escape(spaced)}</p>\n` : ""}<p style="color:#555">${escape(tail)}</p>
</body></html>`,
	};
}

function escape(value: string): string {
	return value.replace(
		/[&<>"]/g,
		(char) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!,
	);
}
