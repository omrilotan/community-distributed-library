import { expect, test } from "vitest";
import { Message } from "@cdl/contracts";
import { languages, type Emails } from "@cdl/languages";
import { codes } from "@cdl/languages/codes";
import { samples } from "./emails-samples.ts";
import { render } from "./templates.ts";

/**
 * Every message the library sends, written down as it is sent: subject, text
 * and HTML, for the fixed words in emails-samples.ts, in each language. The
 * files in __records__ are what members are sent today; a change to one is a
 * change to what they read, and shows in review as exactly that.
 *
 * A language records the messages it has words for. One it has not
 * translated is sent whole in English, and is English's record.
 *
 * To record a deliberate change: `npm t -w @cdl/notify -- emails-record -u`.
 */
for (const locale of codes) {
	test(`every message, ${locale}`, async () => {
		const out: Record<string, unknown> = {};
		for (const name of Object.keys(samples).sort()) {
			const sample = samples[name]!;
			if (languages.email(locale, sample.kind).code !== locale) continue;
			out[name] = render(Message.parse({ ...sample, locale }));
		}
		await expect(JSON.stringify(out, null, "\t") + "\n").toMatchFileSnapshot(
			`./__records__/emails.${locale}.json`,
		);
	});
}

test("every kind of message has samples to record", () => {
	const kinds = Message.options.map((option) => option.shape.kind.value);
	const sampled = new Set(Object.values(samples).map((sample) => sample.kind));
	expect(kinds.filter((kind) => !sampled.has(kind))).toEqual([]);
});

/** Words for a kind of message the contract no longer has: the type check fails. */
type Gone = Exclude<keyof Emails, Message["kind"]>;
const none: [Gone] extends [never] ? true : never = true;

test("every kind of message has its words, and no words are for a kind that is gone", () => {
	const kinds = Message.options.map((option) => option.shape.kind.value);
	for (const kind of kinds)
		expect(typeof languages.email("en", kind).say, kind).toBe("function");
	expect(none).toBe(true);
});

test("a message for a language that is not built is English all through", () => {
	// Every message, not one: each takes its `lang` and direction from the
	// language its words are in, never from the language that was asked for.
	for (const [name, sample] of Object.entries(samples))
		expect(
			render({ ...sample, locale: "zz" } as unknown as Message),
			name,
		).toEqual(render(Message.parse({ ...sample, locale: "en" })));
	const sent = render({
		...samples["loan_message"],
		locale: "zz",
	} as unknown as Message);
	expect(sent.subject).toBe("Sam about “The Hobbit”");
	expect(sent.html).toContain('<html lang="en" dir="ltr">');
});

test("an email says which language it is in, and which way it reads", () => {
	for (const code of codes) {
		const sent = render(
			Message.parse({ ...samples["contact, data"], locale: code }),
		);
		const also = render(
			Message.parse({ ...samples["push_test"], locale: code }),
		);
		// A language with no words for a message sends it whole in English.
		for (const [email, kind] of [
			[sent, "contact"],
			[also, "push_test"],
		] as const) {
			const spoken = languages.email(code, kind).code;
			expect(email.html).toContain(
				`<html lang="${spoken}" dir="${languages.meta(spoken).dir}">`,
			);
		}
	}
});
