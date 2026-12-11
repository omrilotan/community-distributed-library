import { expect, test } from "vitest";
import { Message } from "@cdl/contracts";
import { codes } from "@cdl/languages/codes";
import { samples } from "./emails-samples.ts";
import { render } from "./templates.ts";

/**
 * Every message the library sends, written down as it is sent: subject, text
 * and HTML, for the fixed words in emails-samples.ts, in each language. The
 * files in __records__ are what members are sent today; a change to one is a
 * change to what they read, and shows in review as exactly that.
 *
 * To record a deliberate change: `npm t -w @cdl/notify -- emails-record -u`.
 */
for (const locale of codes) {
	test(`every message, ${locale}`, async () => {
		const out: Record<string, unknown> = {};
		for (const name of Object.keys(samples).sort())
			out[name] = render(Message.parse({ ...samples[name], locale }));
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
