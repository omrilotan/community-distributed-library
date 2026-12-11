import type { SuggestedAccent } from "@cdl/contracts";
import { languages, type Web } from "@cdl/languages";
import { libraryType } from "./library-type.ts";
import { thingHelpers, thingStates, thingWords } from "./i18n-things.ts";
import { dateFormat } from "./dates.ts";
export const locales = ["en", "he"] as const;
export type Locale = (typeof locales)[number];

/**
 * Direction is set once, on <html>. Nothing else in the app branches on it —
 * logical CSS does the rest (packages/design/frontend-conventions.md).
 */
export function direction(locale: Locale): "ltr" | "rtl" {
	return locale === "he" ? "rtl" : "ltr";
}

/** The plain strings: one folder per language, in @cdl/languages. */
type Dictionary = Web;

/** Parameterised strings; the plain ones live in the dictionary. */
function helpers(locale: Locale) {
	const he = locale === "he";
	const conditions: Record<string, string> = he
		? { new: "חדש", good: "טוב", worn: "משומש", fragile: "רעוע" }
		: { new: "new", good: "good", worn: "worn", fragile: "fragile" };
	const states: Record<string, string> = he
		? {
				shelved: "על המדף",
				reserved: "שמור",
				in_transit: "בדרך",
				on_loan: "מושאל",
				unavailable: "לא זמין",
				lost: "אבד",
				retired: "הוסר",
			}
		: {
				shelved: "on the shelf",
				reserved: "reserved",
				in_transit: "in transit",
				on_loan: "on loan",
				unavailable: "unavailable",
				lost: "lost",
				retired: "retired",
			};
	const loanStatuses: Record<string, string> = he
		? {
				requested: "ממתין לתשובה",
				accepted: "אושר — לתאם מסירה",
				declined: "נדחה",
				active: "בהשאלה",
				completed: "הוחזר",
				given: "ניתן במתנה",
				cancelled: "בוטל",
				lost: "אבד",
			}
		: {
				requested: "waiting for an answer",
				accepted: "accepted — arrange the handoff",
				declined: "declined",
				active: "on loan",
				completed: "returned",
				given: "given",
				cancelled: "cancelled",
				lost: "lost",
			};
	const availabilityOf = (copy: {
		state: string;
		lending: string;
		relayAllowed: boolean;
		ownerAtLimit?: boolean;
		ownerAway?: boolean;
		ownerBackOn?: number | null;
		quantity?: number;
		free?: number | null;
	}): string => {
		// The book is on its shelf, its owner is not here to hand it over.
		if (copy.ownerAway && copy.state === "shelved") {
			if (!copy.ownerBackOn) return he ? "בחופשה" : "away";
			const back = dateFormat(he ? "he" : "en", {
				day: "numeric",
				month: "short",
			}).format(copy.ownerBackOn * 1000);
			return he ? `בחופשה · חוזרים ב־${back}` : `away · back ${back}`;
		}
		// The owner has as many out as they lend at once: listed, not lendable today.
		if (copy.ownerAtLimit && copy.state === "shelved") {
			return he ? "הבעלים בשיא ההשאלות" : "owner is fully lent out";
		}
		// A set: how many of it are free right now.
		if (
			copy.state === "shelved" &&
			copy.lending === "lendable" &&
			(copy.quantity ?? 1) > 1 &&
			copy.free != null
		) {
			if (copy.free === 0) return he ? "כולם בחוץ" : "all out";
			return he
				? `${copy.free} מתוך ${copy.quantity} פנויים`
				: `${copy.free} of ${copy.quantity} free`;
		}
		if (copy.state === "shelved" && copy.lending === "lendable") {
			if (he) return copy.relayAllowed ? "זמין · אפשר להעביר הלאה" : "זמין";
			return copy.relayAllowed ? "available · may pass on" : "available";
		}
		if (copy.state === "shelved" && copy.lending === "reference") {
			return he ? "לעיון בלבד" : "reference only";
		}
		if (copy.state === "shelved") return he ? "מושהה" : "paused";
		if (copy.state === "on_loan" && copy.relayAllowed) {
			return he ? "מושאל · אפשר להעביר הלאה" : "on loan · may pass on";
		}
		return states[copy.state] ?? copy.state;
	};
	const plural = (n: number, one: string, many: string) =>
		n === 1 ? one : many;
	return {
		availability: availabilityOf,
		onLoanFor: (d: number) => (he ? `יום ${d + 1}` : `day ${d + 1}`),
		dueIn: (d: number) =>
			he
				? `להחזרה בעוד ${d} ${plural(d, "יום", "ימים")}`
				: `due in ${d} ${plural(d, "day", "days")}`,
		overdueBy: (d: number) =>
			he
				? `באיחור של ${d} ${plural(d, "יום", "ימים")}`
				: `overdue by ${d} ${plural(d, "day", "days")}`,
		unansweredFor: (d: number) =>
			he
				? `ללא מענה ${d} ${plural(d, "יום", "ימים")}`
				: `unanswered for ${d} ${plural(d, "day", "days")}`,
		counterpartSuspended: (name: string) =>
			he
				? `החשבון של \u2068${name}\u2069 מושעה`
				: `\u2068${name}\u2069 is suspended`,
		counterpartSuspendedBody: (name: string) =>
			he
				? `המודרטורים של הספרייה השעו את החשבון של \u2068${name}\u2069, ולכן הודעות ותזכורות כבר לא מגיעות אליו. כדי להסדיר את ההשאלה, להחזיר או לקבל את הספר או כל דבר אחר, כתבו למודרטורים.`
				: `The library's moderators suspended \u2068${name}\u2069, so messages and nudges no longer reach them. To sort out this loan, whether it is getting the book back or anything else, write to the moderators.`,
		composerSuspended: (name: string) =>
			he
				? `אי אפשר לשלוח הודעות ל\u2068${name}\u2069 כל עוד החשבון מושעה.`
				: `Messages cannot reach \u2068${name}\u2069 while they are suspended.`,
		externalSite: (host: string) =>
			he ? `באתר חיצוני: ${host}` : `on an outside website: ${host}`,
		setOf: (n: number) => (he ? `סט של ${n}` : `A set of ${n}`),
		partOfSet: (n: number, of: number) =>
			he ? `${n} מתוך ${of}` : `${n} of ${of}`,
		meetingDetails: (when: string) =>
			he ? `${when} · פרטים` : `${when} · details`,
		acceptAll: (n: number) => (he ? `אישור כל ה־${n}` : `Accept all ${n}`),
		markAllHanded: (n: number) =>
			he ? `סימון: כל ה־${n} נמסרו` : `Mark all ${n} as handed over`,
		markAllReturned: (n: number) =>
			he ? `סימון: כל ה־${n} הוחזרו` : `Mark all ${n} as returned`,
		moreAll: (name: string) =>
			he
				? `כל מה ש\u2068${name}\u2069 משאילים`
				: `Everything \u2068${name}\u2069 lends`,
		moreFrom: (name: string) =>
			he ? `עוד אצל \u2068${name}\u2069` : `\u2068${name}\u2069 also lends`,
		howManyAsk: (free: number) =>
			he ? `כמה (עד ${free})` : `How many (up to ${free})`,
		reportRelayHint: (owner: string) =>
			he
				? `הספר הזה עבר אליכם מהקורא/ת הקודם/ת. דיווח על נזק יגיע גם ל${owner}, הבעלים, שלא היו במסירה.`
				: `This book was passed to you by the previous reader. A damage report also reaches ${owner}, who owns it and was not at the handover.`,
		contactAsYou: (email: string) =>
			he ? `נשיב לכתובת ${email}.` : `We will answer at ${email}.`,
		awayShelf: (date: string) =>
			he
				? `אתם בחופשה עד ${date}. אי אפשר לבקש את הספרים שלכם עד אז.`
				: `You are away until ${date}. Nobody can ask for your books until then.`,
		remindersRan: (summary: string) => {
			const [sent = "0", escalated = "0"] = summary.split(" ");
			return he
				? `נשלחו ${sent} תזכורות, ${escalated} הועברו למודרטורים.`
				: `Sent ${sent} reminders, escalated ${escalated}.`;
		},
		coversTaken: (summary: string) => {
			const [taken = "0", failed = "0"] = summary.split(" ");
			return he
				? `${taken} כריכות הועתקו אלינו, ${failed} נכשלו.`
				: `Took in ${taken} covers, ${failed} could not be fetched.`;
		},
		connectedOn: (date: string) =>
			he ? `חובר ב־${date}` : `Connected ${date}`,
		lastUsed: (date: string) =>
			he ? `שימוש אחרון ${date}` : `last used ${date}`,
		periodName: (p: string) =>
			({
				morning: he ? "בוקר" : "morning",
				afternoon: he ? "צהריים" : "afternoon",
				evening: he ? "ערב" : "evening",
			})[p] ?? p,
		weekdayName: (d: number) =>
			dateFormat(locale, { weekday: "short" }).format(
				new Date(Date.UTC(2024, 0, 7 + d)),
			),
		weekdayLong: (d: number) =>
			dateFormat(locale, { weekday: "long" }).format(
				new Date(Date.UTC(2024, 0, 7 + d)),
			),
		heldFor: (until: string) =>
			he
				? `שמור לחבר/ה מהרשימה עד ${until}`
				: `Held for someone on the waitlist until ${until}`,
		offerHeld: (until: string) =>
			he
				? `עותק שמור לכם עד ${until}.`
				: `A copy is held for you until ${until}.`,
		waitlistPosition: (n: number) =>
			he ? `מקום ${n} בתור` : `position ${n} in the queue`,
		relayVia: (name: string) =>
			he ? `מסירה מ־\u2068${name}\u2069` : `handed on by \u2068${name}\u2069`,
		photoNumber: (n: number) => (he ? `תמונה ${n}` : `Photo ${n}`),
		/** The suggested colours' names, as Flat UI gives them in English. */
		accentName: (id: SuggestedAccent) =>
			(he
				? {
						"green-sea": "ים ירוק",
						nephritis: "נפריט",
						"belize-hole": "החור של בליז",
						wisteria: "ויסטריה",
						"midnight-blue": "כחול חצות",
						orange: "כתום",
						pumpkin: "דלעת",
						pomegranate: "רימון",
						silver: "כסף",
						asbestos: "אסבסט",
					}
				: {
						"green-sea": "Green Sea",
						nephritis: "Nephritis",
						"belize-hole": "Belize Hole",
						wisteria: "Wisteria",
						"midnight-blue": "Midnight Blue",
						orange: "Orange",
						pumpkin: "Pumpkin",
						pomegranate: "Pomegranate",
						silver: "Silver",
						asbestos: "Asbestos",
					})[id],
		/** Things to say to an assistant, for the top of the connect page. */
		connectExamples: he
			? [
					"להוסיף למדף שלי את הספרים שבתמונה",
					"אילו ספרים שלי מושאלים עכשיו, ומתי הם חוזרים?",
					"למישהו בסביבה יש את „ההוביט”? לבקש אותו בשבילי",
					"אני בחופשה עד ה־20: שאף אחד לא יבקש את הספרים שלי עד אז",
				]
			: [
					"Add the books in this photo to my shelf",
					"Which of my books are out, and when are they due back?",
					"Does anyone nearby have The Hobbit? Ask for it for me",
					"I am away until the 20th: hold my books until then",
				],
		/** What a connected assistant can and cannot do, for the connect page. */
		assistantCan: he
			? [
					"לחפש בקטלוג ולראות מה זמין לידכם",
					"לרשום ספרים משלכם, כולל צילום כריכה",
					"לבקש ספר, לאשר או לדחות בקשות, לשלוח הודעות בהשאלה",
					"להזכיר בעדינות (פעם ביום)",
					"למודרטורים: לתקן כל ספר ואת הכריכה שלו, ולנהל את אוצר התגיות",
					"למנהלי הספרייה: לבדוק שהספרייה עובדת, לראות אם הגיבויים והתזכורות רצו, לברר למה מישהו לא קיבל הודעה, ולראות את מספרי השבוע",
				]
			: [
					"Search the catalogue and see what is available near you",
					"List your own books, cover photo included",
					"Request a book, answer requests, message on a loan",
					"Send a gentle reminder (once a day)",
					"For moderators: correct any book and its cover, and keep the tag vocabulary",
					"For the library's admins: check the library is working, see that backups and reminders ran, find out why someone missed a notice, and see the week's numbers",
				],
		assistantCannot: he
			? [
					"לסמן מסירה או החזרה, זה נעשה ביד",
					"לראות כתובות או אימיילים של חברים אחרים",
				]
			: [
					"Mark a handoff or a return: that is done by hand",
					"See other members' addresses or emails",
				],
		memberStatusName: (status: string) =>
			(he
				? {
						active: "פעיל/ה",
						suspended: "מושעה/ית",
						pending: "ממתין/ה",
						left: "עזב/ה",
					}
				: {
						active: "Active",
						suspended: "Suspended",
						pending: "Pending",
						left: "Left",
					})[status] ?? status,
		/** Who has the book from whom, in words: an arrow does not turn in Hebrew. */
		loanParties: (borrower: string, lender: string) =>
			he
				? `\u2068${borrower}\u2069 שואל/ת מ־\u2068${lender}\u2069`
				: `\u2068${borrower}\u2069 borrowing from \u2068${lender}\u2069`,
		relayHandover: (holder: string, borrower: string) =>
			he
				? `⁨${holder}⁩ מעביר/ה ישירות ל־⁨${borrower}⁩, ושניהם קובעים ביניהם מתי.`
				: `⁨${holder}⁩ hands it straight to ⁨${borrower}⁩; the two of them arrange when.`,
		webhooksReplay: (url: string) =>
			he
				? `החמצתם משהו? ${url} מחזיר את האירועים מאז מזהה נתון.`
				: `Missed some? ${url} replays events after a given id.`,
		webhookPingFailed: (code: string) =>
			he
				? `הפינג נכשל${code && code !== "0" ? ` (HTTP ${code})` : ""}.`
				: `Ping failed${code && code !== "0" ? ` (HTTP ${code})` : ""}.`,
		webhookLast: (status: number | null, at: number, loc: string) =>
			`${he ? "אחרון" : "last"} ${status ?? "—"} ${dateFormat(loc === "he" ? "he-IL" : "en-GB", { dateStyle: "short", timeStyle: "short" }).format(at * 1000)}`,
		addedCount: (n: number) =>
			he ? `${n} נוספו הפעם` : `${n} added this session`,
		addedCopy: (title: string) =>
			he ? `«${title}» נוסף למדף שלך.` : `“${title}” is on your shelf.`,
		waitingCount: (n: number) =>
			he
				? `${n} ${plural(n, "שכן/ה מחכה", "שכנים מחכים")}`
				: `${n} ${plural(n, "neighbour is", "neighbours are")} waiting`,
		askByText: (by: string) =>
			by === "today"
				? he
					? "היום"
					: "Today"
				: by === "week"
					? he
						? "השבוע"
						: "This week"
					: he
						? "בלי לחץ"
						: "No rush",
		askDaysText: (days: number) =>
			days <= 1
				? he
					? "ליום"
					: "For a day"
				: days <= 3
					? he
						? "לסוף שבוע"
						: "For a weekend"
					: he
						? "לשבוע"
						: "For a week",
		askOffersCount: (n: number) =>
			he
				? n === 1
					? "לשכן/ה אחד/ת יש"
					: `ל־${n} שכנים יש`
				: `${n} ${plural(n, "neighbour has", "neighbours have")} one`,
		offerWhen: (name: string) =>
			he ? `מתי ⁨${name}⁩ יכול/ה לבוא?` : `When can ⁨${name}⁩ come by?`,
		offerPrivacy: (name: string) =>
			he
				? `⁨${name}⁩ רואה לאן לבוא רק אחרי שלקח/ה את ההצעה. ההצעה לא מוסיפה דבר למדף שלכם.`
				: `⁨${name}⁩ sees where to come only after taking your offer. Offering puts nothing on your shelf.`,
		offerSent: (name: string) =>
			he
				? `הוצע. נודיע לכם אם ⁨${name}⁩ לוקח/ת.`
				: `Offered. You will hear if ⁨${name}⁩ takes it.`,
		offerTo: (name: string) =>
			he ? `הוצע ל⁨${name}⁩` : `Offered to ⁨${name}⁩`,
		/** When the asker may come by, as the one who offered said it. */
		comeText: (come: string, time: string | null) =>
			come === "now"
				? he
					? `אפשר לבוא עד ${time ?? ""}`
					: `Come by until ${time ?? ""}`
				: come === "later"
					? he
						? `היום החל מ־${time ?? ""}`
						: `Today from ${time ?? ""}`
					: he
						? "בזמנים הרגילים, קובעים יחד"
						: "At their usual times; you arrange it together",
		askedFor: (what: string) =>
			he ? `התבקש: ⁨${what}⁩` : `Asked for: ⁨${what}⁩`,
		keepTitle: (name: string) =>
			he
				? `להשאיר את «${name}» על המדף לפעם הבאה?`
				: `Keep your “${name}” on your shelf for next time?`,
		keepSorted: (name: string) =>
			he
				? `⁨${name}⁩ כבר לא צריך/ה את זה. תודה שהצעתם.`
				: `⁨${name}⁩ no longer needs one. Thank you for offering.`,
		keepReturned: (name: string) =>
			he ? `חזר מ⁨${name}⁩.` : `It is back from ⁨${name}⁩.`,
		teaserCounts: (copies: number, waiting: number) =>
			he
				? `${copies} ${plural(copies, "עותק", "עותקים")} בקהילה · ${waiting} ${plural(waiting, "ממתין/ה", "ממתינים")}`
				: `${copies} ${plural(copies, "copy", "copies")} in the community · ${waiting} waiting`,
		requestHeld: (name: string, minutes: number) =>
			he
				? `הבקשה תגיע אל ${name} בעוד ${minutes} ${plural(minutes, "דקה", "דקות")}. ביטול לפני כן, והיא לא תגיע בכלל.`
				: `${name} hears about it in ${minutes} ${plural(minutes, "minute", "minutes")}. Cancel before then and they never will.`,
		tooManyLinks: (minutes: number) =>
			he
				? `נשלחו כבר כמה קישורי כניסה. בדקו את תיבת הדואר (גם בספאם) ונסו שוב בעוד ${minutes} ${plural(minutes, "דקה", "דקות")}.`
				: `Several sign-in links have gone out already. Check your inbox, including spam, and try again in ${minutes} ${plural(minutes, "minute", "minutes")}.`,
		copiesBadge: (total: number, available: number, mine: boolean) => {
			if (total === 1 && mine) return he ? "שלכם" : "yours";
			if (available === 0) return he ? "מושאל" : "all out";
			if (total === 1) return he ? "זמין" : "available";
			return he
				? `${available} מתוך ${total} זמינים`
				: `${available} of ${total} free`;
		},
		andOthers: (n: number) => (he ? `ועוד ${n}` : `and ${n} more`),
		placeMissingVisitor: (name: string) =>
			he
				? `עוד לא צוין מקום מפגש. שאלו את \u2068${name}\u2069 בהודעות.`
				: `\u2068${name}\u2069 has not said where to meet yet. Ask in the messages.`,
		/** How it works, in three lines. */
		setupStepOf: (n: number, of: number) =>
			he ? `שלב ${n} מתוך ${of}` : `Step ${n} of ${of}`,
		withinKm: (km: number) => (he ? `עד ${km} ק״מ` : `Up to ${km} km`),
		booksTotal: (n: number) =>
			he
				? n === 1
					? "ספר אחד"
					: `${n} ספרים`
				: `${n} ${plural(n, "book", "books")}`,
		copiesSummary: (total: number, free: number) =>
			he
				? `${total} ${plural(total, "עותק", "עותקים")}, ${free} ${plural(free, "זמין", "זמינים")}`
				: `${total} ${plural(total, "copy", "copies")}, ${free} free`,
		myLoanBadge: (status: "requested" | "accepted" | "active") =>
			he
				? { requested: "ביקשתם", accepted: "אושר לכם", active: "אצלכם" }[status]
				: { requested: "you asked", accepted: "agreed", active: "with you" }[
						status
					],
		withYou: (due: string | null) =>
			he
				? due
					? `אצלכם עד ${due}.`
					: "אצלכם עכשיו."
				: due
					? `With you, due back ${due}.`
					: "With you now.",
		// Sent by an assistant for someone: said on the message, to both sides.
		sentVia: (client: string) =>
			he ? `נשלח דרך \u2068${client}\u2069` : `sent via \u2068${client}\u2069`,
		madeVia: (client: string) =>
			he ? `דרך \u2068${client}\u2069` : `via \u2068${client}\u2069`,
		actionsFor: (name: string) =>
			he
				? `פעולות עבור \u2068${name}\u2069`
				: `Actions for \u2068${name}\u2069`,
		mergeKeeping: (title: string) =>
			he ? `איחוד תחת «${title}»` : `Merge, keep “${title}”`,
		inviteWaiting: (days: number) =>
			he
				? `ממתינה \u00b7 פגה בעוד ${days} ${plural(days, "יום", "ימים")}`
				: `waiting \u00b7 expires in ${days} ${plural(days, "day", "days")}`,
		inviteMessage: (community: string) =>
			he
				? `אני בספרייה השכונתית של ${community} — משאילים ספרים בין שכנים. מצטרפים כאן:`
				: `I am in the ${community} neighbourhood library — neighbours lending each other books. Join here:`,
		// A link that cannot let anyone in, said for what it was: one
		// person's, a group's, or one day's. Every one ends by saying who can
		// invite them instead (inviteAskMembers, inviteAskModerators).
		inviteOneUsed: he
			? "ההזמנה הזו נועדה לאדם אחד, והיא כבר נוצלה. אי אפשר להעביר הזמנות הלאה."
			: "This invite was for one person, and it has been used. Invites can’t be passed on.",
		inviteFull: (places: number) =>
			he
				? `ההזמנה הזו מלאה: כל ${places} המקומות כבר נתפסו.`
				: `This invite is full: all ${places} places have been taken.`,
		inviteOver: he ? "תוקף ההזמנה הזו פג." : "This invite has expired.",
		inviteWasForDay: (day: string) =>
			he
				? `ההזמנה הזו הייתה בתוקף רק ב${day}.`
				: `This invite was for ${day} only.`,
		inviteOpensOn: (day: string) =>
			he
				? `ההזמנה הזו תיפתח ב${day}. חזרו אז.`
				: `This invite opens on ${day}. Come back then.`,
		inviteAskMembers: he
			? "כל חבר או חברה בספרייה יכולים להזמין אתכם בכל עת, אז פנו למישהו שאתם מכירים שם."
			: "Any member of the library can invite you at any time, so ask someone you know there.",
		inviteAskModerators: he
			? "מנהלי הספרייה יכולים להזמין אתכם בכל עת, אז פנו לאחד מהם."
			: "The library’s moderators can invite you at any time, so ask one of them.",
		// Passing a link on: its code, and for moderators a sign to print.
		showQr: he ? "הצגת קוד QR" : "Show QR code",
		hideQr: he ? "הסתרת קוד QR" : "Hide QR code",
		inviteQrAlt: he ? "קוד QR לקישור ההזמנה" : "QR code for the invite link",
		downloadPng: he ? "הורדה כ-PNG" : "Download PNG",
		downloadSvg: he ? "הורדה כ-SVG" : "Download SVG",
		signMake: he ? "יצירת שלט הצטרפות להדפסה" : "Make a join sign to print",
		signHint: he
			? "הדפיסו על דף A4 וקפלו לאורך הקווים המקווקווים למשולש שעומד על השולחן. שתי הרצועות שבקצוות נפגשות מתחתיו: הדביקו אותן זו על זו, וכך הבסיס כפול ויציב."
			: "Print it on A4 and fold along the dashed lines into a triangle that stands on a table. The two end strips meet underneath: glue one on the other, for a base twice as thick and steady.",
		// Said after the hint where the link will not be there next time.
		signNow: he
			? "הכינו אותו עכשיו: הקישור מוצג רק הפעם."
			: "Make it now: the link is shown only this once.",
		// A link its maker can see again while it is open.
		inviteShowLink: he ? "הצגת הקישור" : "Show link",
		inviteShownAgain: he
			? "שלחו כשנוח לכם. עד שישתמשו בו, אפשר להציג אותו שוב מהרשימה שלמטה."
			: "Send it when you are ready. Until it is used, you can show it again from the list below.",
		inviteCreatedKept: he
			? "קישור ההזמנה שלכם. כל עוד הוא פעיל, אפשר להציג אותו שוב מהרשימה שלמטה."
			: "Your invite link. While it is live, you can show it again from the list below.",
		inviteLinkGone: he
			? "אי אפשר להציג את הקישור הזה: הוא נוצר לפני שקישורים נשמרו, או שכבר אינו פתוח. צרו קישור חדש."
			: "That link cannot be shown: it was made before links were kept, or it is no longer open. Make a new one.",
		signPdf: he ? "הורדה כ-PDF ‏(A4)" : "Download PDF (A4)",
		signPreview: he
			? "תצוגה מקדימה של שלט ההצטרפות"
			: "Preview of the join sign",
		signFailed: he
			? "לא הצלחנו ליצור את הקובץ. נסו שוב."
			: "Could not make that file. Try again.",
		signScan: he ? "סרקו כדי להצטרף" : "Scan to join",
		signTodayOnly: (day: string) =>
			he ? `היום בלבד \u00b7 ${day}` : `Today only \u00b7 ${day}`,
		signJoinBy: (day: string) =>
			he ? `אפשר להצטרף עד ${day}` : `Join by ${day}`,
		signFold: he
			? "קפלו לאורך הקווים המקווקווים \u00b7 שתי הרצועות שבקצוות הן הבסיס \u00b7 הדביקו אותן זו על זו"
			: "Fold along the dashed lines \u00b7 the two end strips are the base \u00b7 glue one on the other",
		signGlue: he
			? "הדבקה: הניחו כאן את הרצועה שבקצה השני"
			: "Glue: lay the strip from the other end on this one",
		signMadeWith: "Community Distributed Library",
		// A moderator's link: for some days, or for one day, an event's.
		inviteModeDays: he ? "למספר ימים" : "For a number of days",
		inviteModeDate: he ? "ליום אחד (לאירוע)" : "For one day (an event)",
		inviteDate: he ? "התאריך" : "Date",
		inviteEventWhy: he
			? "מארגנים אירוע? צרו קישור אחד לכל מי שמגיע, שעובד רק באותו יום, והדפיסו אותו כשלט לשולחן. אנשים מצטרפים במקום, ולקישור שנסגר בחצות אין טעם להעביר הלאה."
			: "Running an event? Make one link for everyone there that works on that day only, and print it as a sign for the table. People join on the spot, and a link that closes at midnight isn\u2019t worth passing on.",
		inviteDayZone: (zone: string) =>
			he
				? `הקישור יעבוד ביום שתבחרו מ-00:00 עד 23:59 לפי שעון ${zone}, אזור הזמן של הספרייה.`
				: `It works on the day you pick, from 00:00 to 23:59 ${zone} time: the library\u2019s time zone.`,
		inviteWorksOn: (day: string, zone: string) =>
			he
				? `בתוקף ב${day}, 00:00\u201323:59 לפי שעון ${zone} (אזור הזמן של הספרייה).`
				: `Works on ${day}, 00:00\u201323:59 ${zone} time (the library\u2019s time zone).`,
		inviteWorksUntil: (when: string) =>
			he ? `בתוקף עד ${when}.` : `Works until ${when}.`,
		inviteOnlyOn: (day: string) => (he ? `רק ב${day}` : `${day} only`),
		inviteDateInvalid: he
			? "בחרו יום מהיום ועד חודש קדימה."
			: "Pick a day from today up to a month ahead.",
		/** "Thursday 20 Nov", in the library's time zone. */
		inviteDay: (seconds: number) =>
			dateFormat(he ? "he" : "en-GB", {
				weekday: "long",
				day: "numeric",
				month: "short",
			}).format(seconds * 1000),
		startTitle: (community: string) =>
			he ? `ברוכים הבאים ל${community}` : `Welcome to ${community}`,
		youReported: (kind: string) =>
			he
				? `דיווחת למודרטורים: ${kind}`
				: `You reported this to the moderators: ${kind}`,
		reportedBy: (name: string, kind: string) =>
			he ? `דיווח של ${name}: ${kind}` : `${name} reported: ${kind}`,
		calendarTitle: (direction: "out" | "back", book: string, other: string) =>
			direction === "out"
				? he
					? `מסירת «${book}» – ${other}`
					: `Handing over “${book}” – ${other}`
				: he
					? `החזרת «${book}» – ${other}`
					: `Returning “${book}” – ${other}`,
		memberLoanCounts: (borrowed: number, lent: number, open: number) =>
			he
				? `שאלו ${borrowed} · השאילו ${lent} · פתוחות ${open}`
				: `${borrowed} borrowed · ${lent} lent · ${open} open`,
		inviteLinkFacts: (by: string, on: string, uses: number, max: number) =>
			he
				? `בקישור של ${by} מ־${on}, שנוצל ${uses} מתוך ${max}`
				: `on a link ${by} made on ${on}, used ${uses} of ${max}`,
		taggingPosition: (n: number, total: number) =>
			he ? `${n} מתוך ${total}` : `${n} of ${total}`,
		taggingNewValue: (group: string) =>
			he ? `+ ${group} חדש/ה` : `+ new ${group.toLowerCase()}`,
		taggingMissing: (group: string) =>
			he ? `בלי ${group}` : `No ${group.toLowerCase()}`,
		taggingMissingDone: (group: string) =>
			he
				? `לא נשאר כלום בלי ${group}.`
				: `Nothing left without ${group.toLowerCase()}.`,
		unread: (n: number) => (he ? (n === 1 ? "חדש" : `${n} חדשים`) : `${n} new`),
		contactTopicName: (topic: string) =>
			({
				feedback: he ? "משוב" : "Feedback",
				data: he ? "בקשת מידע" : "Data request",
				complaint: he ? "תלונה" : "Complaint",
			})[topic] ?? topic,
		adminMessagesHandled: (on: string) =>
			he ? `טופל ב־${on} ·` : `Handled on ${on} ·`,
		pageOf: (page: number, pages: number) =>
			he ? `עמוד ${page} מתוך ${pages}` : `Page ${page} of ${pages}`,
		logAction: (action: string) => {
			const names: Record<string, [string, string]> = {
				"POST /v1/admin/members/:id/role": ["Changed a role", "שינוי תפקיד"],
				"POST /v1/admin/members/:id/status": [
					"Changed a member's status",
					"שינוי מצב חבר/ה",
				],
				"POST /v1/admin/members/:id/invites/revoke": [
					"Revoked a member's invites",
					"ביטול הזמנות של חבר/ה",
				],
				"POST /v1/admin/members/:id/export": [
					"Exported a member's data",
					"ייצוא המידע של חבר/ה",
				],
				"POST /v1/admin/members/:id/erase": ["Deleted a member", "מחיקת חבר/ה"],
				"POST /v1/admin/copies/:id/retire": [
					"Took a copy off the shelves",
					"הורדת עותק מהמדפים",
				],
				"POST /v1/admin/invites": ["Made an invite link", "יצירת קישור הזמנה"],
				"POST /v1/admin/invites/:id/revoke": [
					"Revoked an invite link",
					"ביטול קישור הזמנה",
				],
				"PATCH /v1/admin/works/:id": ["Corrected a book", "תיקון פרטי ספר"],
				"POST /v1/works/:id/merge": [
					"Merged a book into another",
					"איחוד ספרים",
				],
				"PUT /v1/works/:id/tags": ["Tagged a book", "תיוג ספר"],
				"POST /v1/admin/reports/:id/:action": [
					"Closed a report",
					"סגירת דיווח",
				],
				"POST /v1/admin/reports/:id/replies": [
					"Wrote to a reporter",
					"כתיבה למדווח/ת",
				],
				"POST /v1/admin/tags": ["Added a tag", "הוספת תגית"],
				"PATCH /v1/admin/tags/:slug": ["Edited a tag", "עריכת תגית"],
				"DELETE /v1/admin/tags/:slug": ["Removed a tag", "הסרת תגית"],
				"PATCH /v1/admin/tag-namespaces/:id": [
					"Renamed a tag group",
					"שינוי שם קבוצת תגיות",
				],
				"POST /v1/admin/tag-proposals/:id/approve": [
					"Approved a tag suggestion",
					"אישור הצעת תגית",
				],
				"POST /v1/admin/tag-proposals/:id/decline": [
					"Declined a tag suggestion",
					"דחיית הצעת תגית",
				],
				"POST /v1/admin/contact/:id/:action": [
					"Handled a message",
					"טיפול בהודעה",
				],
				"PATCH /v1/admin/settings": [
					"Changed the library's settings",
					"שינוי הגדרות הספרייה",
				],
				"POST /v1/admin/backup": ["Took a backup", "גיבוי"],
				"POST /v1/admin/covers/rehost": [
					"Took in outside covers",
					"העברת כריכות",
				],
				"POST /v1/admin/reminders/run": ["Ran the reminders", "הרצת תזכורות"],
			};
			const name = names[action];
			return name ? name[he ? 1 : 0] : action;
		},
		openInviteLine: (made: string, until: string, uses: number, max: number) =>
			he
				? `נוצר ב־${made}, בתוקף עד ${until}, נוצל ${uses} מתוך ${max}`
				: `Made ${made}, open until ${until}, used ${uses} of ${max}`,
		eraseConfirm: (name: string) =>
			he
				? `כדי לאשר, הקלידו את השם: ${name}`
				: `To confirm, type their name: ${name}`,
		dataRequestsLine: (open: number, days: number) =>
			he
				? `${open} ממתינות; הוותיקה בת ${days} ימים. יש חודש לענות.`
				: `${open} waiting; the oldest is ${days} days old. There is a month to answer.`,
		writeToReporter: (name: string) =>
			he ? `כתיבה אל ${name}` : `Write to ${name}`,
		reportKindName: (k: string) =>
			({
				damage: he ? "נזק" : "Damaged",
				loss: he ? "אובדן" : "Lost",
				no_show: he ? "לא הגיע/ה" : "No-show",
				conduct: he ? "התנהגות" : "Conduct",
				other: he ? "אחר" : "Other",
			})[k] ?? k,
		reportKindHint: (k: string) =>
			({
				damage: he ? "הגיע או חזר פגום." : "It arrived or came back damaged.",
				loss: he
					? "אי אפשר למצוא אותו. אף אחד אחר לא יוכל לבקש אותו עד שיימצא."
					: "It can't be found. No one else can ask for it until it turns up.",
				no_show: he
					? "לא הגיעו למפגש שנקבע."
					: "They didn't come to the time you agreed.",
				conduct: he
					? "משהו שנאמר או נעשה לא היה בסדר."
					: "Something they said or did wasn't OK.",
				other: he ? "כל דבר אחר." : "Anything else.",
			})[k] ?? "",
		reportStatusName: (status: string) =>
			({
				open: he ? "פתוח" : "Open",
				resolved: he ? "טופל" : "Resolved",
				dismissed: he ? "נדחה" : "Dismissed",
			})[status] ?? status,
		reportedAgo: (d: number) =>
			he
				? `דווח לפני ${d} ${plural(d, "יום", "ימים")}`
				: `reported ${d} ${plural(d, "day", "days")} ago`,
		handedOn: (date: string) =>
			he ? `נמסר ב־${date}` : `Handed over on ${date}`,
		dueOn: (date: string) => (he ? `להחזרה עד ${date}` : `due ${date}`),
		returnedOn: (date: string) =>
			he ? `הוחזר ב־${date}` : `Returned on ${date}`,
		resultsFor: (q: string) =>
			he ? `תוצאות עבור „${q}”` : `Results for “${q}”`,
		booksFrom: (name: string) =>
			name
				? he
					? `ספרים של ${name}`
					: `Books from ${name}`
				: he
					? "ספרים של חבר/ה בקהילה"
					: "Books from this member",
		otherBooksFrom: (name: string) =>
			he ? `עוד ספרים של ${name}` : `More books from ${name}`,
		pages: (n: number) => (he ? `${n} עמודים` : `${n} pages`),
		loanLengthDays: (n: number) =>
			he
				? `${n} ${plural(n, "יום", "ימים")}`
				: `${n} ${plural(n, "day", "days")}`,
		removeFilters: (n: number) =>
			he
				? n === 1
					? "הסרת הסינון"
					: "הסרת המסננים"
				: n === 1
					? "Remove filter"
					: "Remove filters",
		conditionName: (c: string) => conditions[c] ?? c,
		stateName: (s: string) => states[s] ?? s,
		/** A loan that ended in a gift is completed too, but not returned. */
		loanStatus: (s: string, outcome?: string | null) =>
			(s === "completed" && outcome === "given"
				? loanStatuses.given
				: loanStatuses[s]) ?? s,
		youOfferedToKeep: (name: string) =>
			he
				? `הצעתם ל־⁨${name}⁩ לשמור אותו.`
				: `You offered to let ⁨${name}⁩ keep it.`,
		theyAskToKeep: (name: string) =>
			he
				? `⁨${name}⁩ מבקש/ת להשאיר אותו אצלו/ה.`
				: `⁨${name}⁩ asks to keep it.`,
		theyOfferToKeep: (name: string) =>
			he
				? `⁨${name}⁩ מציע/ה שיישאר אצלכם.`
				: `⁨${name}⁩ offers to let you keep it.`,
		giveItTo: (name: string) =>
			he ? `לתת אותו ל־⁨${name}⁩` : `Give it to ⁨${name}⁩`,
		giveWaitingBorrower: (n: number) =>
			he
				? `${n === 1 ? "שכן/ה אחד/ת מחכה" : `${n} שכנים מחכים`} לקרוא את הספר הזה. אם הוא יישאר אצלכם, הוא יחזור לספרייה כשתסיימו.`
				: `${n === 1 ? "A neighbour is" : `${n} neighbours are`} waiting to read this. If you keep it, it goes back into the library when you have finished.`,
		giveWaitingLender: (n: number, name: string) =>
			he
				? `${n === 1 ? "שכן/ה אחד/ת מחכה" : `${n} שכנים מחכים`} לקרוא את הספר הזה. אם הוא יישאר אצל ⁨${name}⁩, הוא יחזור לספרייה בסיום.`
				: `${n === 1 ? "A neighbour is" : `${n} neighbours are`} waiting to read this. If ⁨${name}⁩ keeps it, it goes back into the library when they have finished.`,
		givenTo: (name: string, date: string) =>
			he ? `ניתן ל־⁨${name}⁩ ב־${date}` : `Given to ⁨${name}⁩ on ${date}`,
		givenToYou: (date: string) =>
			he ? `ניתן לכם ב־${date}` : `Given to you on ${date}`,
		givenFrom: (name: string, date: string) =>
			he
				? `ניתן על ידי ⁨${name}⁩ דרך הספרייה, ${date}`
				: `Given by ⁨${name}⁩ through the library, ${date}`,
		backOnShelfOn: (date: string) =>
			he
				? `חוזר למדף הספרייה ב־${date}`
				: `Back on the library shelf on ${date}`,
	};
}

export type Strings = Dictionary & ReturnType<typeof helpers>;

/**
 * Every word on screen, in the reader's language and the library's type: a
 * library of things lays its words (i18n-things.ts) over the book words.
 */
export function strings(locale: Locale): Strings {
	const base = { ...languages.web(locale, "books"), ...helpers(locale) };
	if (libraryType() !== "things") return base;
	const stateName = (s: string) =>
		(thingStates[locale] as Record<string, string>)[s] ?? base.stateName(s);
	return {
		...base,
		...thingWords[locale],
		...thingHelpers(locale),
		stateName,
	} as Strings;
}

/** Distances and numbers go through Intl, never string concatenation. */
export function formatDistance(
	locale: Locale,
	metres: number | null,
): string | null {
	if (metres === null) return null;
	const formatter = new Intl.NumberFormat(locale, {
		style: "unit",
		unit: metres >= 1000 ? "kilometer" : "meter",
		maximumFractionDigits: metres >= 1000 ? 1 : 0,
	});
	return formatter.format(metres >= 1000 ? metres / 1000 : metres);
}
