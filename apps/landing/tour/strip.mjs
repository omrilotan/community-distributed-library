// The tour's strip as HTML, for build.mjs: story.mjs says what happens and in
// which order, beats.json (written by capture.mjs) holds what the library
// said and how big each screen came out. Nothing here is drawn at runtime:
// the page is plain HTML and works without scripts.
import { readFileSync } from "node:fs";
import { PEOPLE, story } from "./story.mjs";

// The email Worker's own code, so a notification here says what a library's
// says today (services/notify/src/templates.ts names this file in return).
const { render } = await import("../../../services/notify/src/templates.ts");

const here = new URL(".", import.meta.url);
const escape = (text) =>
	String(text)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");

/** Both formats of a picture, the page's place for it held before it loads. */
const picture = (path, [width, height], alt, eager) =>
	`<picture><source srcset="${path}.webp" type="image/webp" /><img src="${path}.jpg" width="${width}" height="${height}" alt="${escape(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} /></picture>`;

/** Whose phone, or whose side of the street. */
const chip = (who) =>
	who === "both"
		? ""
		: `<p class="who"><img src="/images/tour-${who}-drawn.jpg" width="200" height="200" alt="" loading="lazy" />${PEOPLE[who].name}</p>`;

const weekday = (day) =>
	new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
		weekday: "long",
		timeZone: "UTC",
	});

function body(beat, beats, first) {
	if (beat.scene)
		return `<figure class="panel">${picture(`/images/tour-${beat.scene}-drawn`, beat.size, beat.alt, first)}<figcaption>${escape(beat.text)}</figcaption></figure>`;
	if (beat.screen) {
		const size = beats.screens[beat.screen];
		if (!size) throw new Error(`No screen "${beat.screen}": run npm run tour`);
		return `${chip(beat.who)}<figure class="phone">${picture(`/images/tour/${beat.screen}`, [size.width, size.height], beat.alt)}<figcaption><h3>${escape(beat.heading)}</h3><p>${escape(beat.text)}</p></figcaption></figure>`;
	}
	if (beat.notice) {
		const sent = beats.notices[beat.notice];
		if (!sent) throw new Error(`No notice "${beat.notice}": run npm run tour`);
		const { subject, text } = render(sent.message);
		// As services/notify/src/index.ts makes a notification of a message.
		const said = {
			title: subject,
			body: text.split("\n").find((line) => line.trim()) ?? "",
		};
		return `${chip(beat.who)}<div class="notice"><p class="notice-app"><svg data-icon="bell-ringing" class="icon"></svg><span>Our Street Library</span><span data-markdown="skip">now</span></p><p class="notice-title">${escape(said.title)}</p><p class="notice-body">${escape(said.body)}</p></div>${beat.text ? `<p class="aside">${escape(beat.text)}</p>` : ""}`;
	}
	throw new Error(`A beat that is nothing: ${JSON.stringify(beat)}`);
}

/** What the clock in the middle says. */
function time(beat, beats) {
	if (beat.time === "handoff")
		return `${weekday(beats.handoff.day)} ${beats.handoff.period}`;
	if (beat.time === "later") return `${beats.daysLater} days later`;
	return beat.time;
}

export function strip(
	beats = JSON.parse(readFileSync(new URL("beats.json", here), "utf8")),
) {
	const items = story.map((beat, index) => {
		if (beat.time)
			return `<li class="beat time"><p><svg data-icon="clock" class="icon"></svg>${escape(time(beat, beats))}</p></li>`;
		if (beat.pair)
			return `<li class="beat pair">${beat.pair.map((half) => `<div class="half ${half.who}">${body(half, beats)}</div>`).join("")}</li>`;
		const classes = [
			"beat",
			beat.who,
			beat.wide && "wide",
			beat.small && "small",
		]
			.filter(Boolean)
			.join(" ");
		return `<li class="${classes}">${body(beat, beats, index === 0)}</li>`;
	});
	return `<ol class="strip">\n${items.join("\n")}\n</ol>`;
}

/** The two of them, above the strip. */
export function cast() {
	return `<ul class="cast">${Object.entries(PEOPLE)
		.map(
			([who, { name, line }]) =>
				`<li class="${who}"><img src="/images/tour-${who}-drawn.jpg" width="200" height="200" alt="" /><span><b>${name}</b> ${escape(line)}</span></li>`,
		)
		.join("")}</ul>`;
}
