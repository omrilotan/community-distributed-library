// The tour, in order (/tour): one loan between two made-up neighbours, told
// as a strip. Each entry is one beat:
//
//   scene    a drawing (site/images/tour-<scene>-drawn.jpg and .webp)
//   screen   what a phone shows (site/images/tour/<screen>.*, capture.mjs)
//   notice   what a phone says (beats.json, capture.mjs; its words are the
//            library's own, so none are written here)
//   time     time passing; "handoff" is the day and period they agreed
//
// `who` is whose side of the page it sits on: "sam", "dana" or "both".
// A `pair` is two beats side by side. capture.mjs names the same screens and
// notices; tour.test.js fails when the two lists differ.

export const PEOPLE = {
	sam: { name: "Sam", line: "moved in last month" },
	dana: { name: "Dana", line: "has more books than shelves" },
};

/** Every beat on its own: a pair counts as its two halves. */
export const every = () => story.flatMap((beat) => beat.pair ?? [beat]);

export const story = [
	{
		scene: "street",
		who: "both",
		wide: true,
		size: [1200, 800],
		alt: "A street of terraced brick houses at dusk, a wheelie bin at every kerb, one upstairs window lit and a fox trotting along the pavement",
		text: "The night before bin day. Sam moved in a month ago and has not yet met a single neighbour.",
	},
	{
		scene: "sam-finds",
		who: "sam",
		size: [800, 800],
		alt: "Sam curled up on a sofa under a blanket, grinning at a phone, a mug of tea on the armrest and a nearly empty bookshelf behind",
		text: "The house is still in boxes. The books are in one of them, somewhere.",
	},
	{
		screen: "shelves",
		who: "sam",
		heading: "The street's library",
		text: "Twelve books on neighbours' shelves, each with how far away it is and whether it is free.",
		alt: "The library's front page on Sam's phone: a search box and a grid of book covers, each marked available, with its owner's name and distance",
	},
	{
		scene: "over-shoulder",
		who: "sam",
		small: true,
		size: [800, 800],
		alt: "Over Sam's shoulder: two hands holding a phone, a thumb about to tap, moving boxes and an empty bookshelf out of focus behind",
		text: "One of them is about bins.",
	},
	{
		screen: "ask",
		who: "sam",
		heading: "Sam asks",
		text: "The book's page says who has it and roughly where: a circle on the map, never a pin. A note for the owner is optional.",
		alt: "The book's page on Sam's phone: Dana has the only copy, 700 metres away, a Borrow button, and a note Sam has typed for the owner",
	},
	{
		screen: "asked",
		who: "sam",
		heading: "Five minutes to think again",
		text: "The owner hears in five minutes. Until then Sam can take the request back, and nobody ever knows.",
		alt: "The same page after asking: a message that the owner hears about it in five minutes and that Sam can cancel until then",
	},
	{ time: "Five minutes later" },
	{
		scene: "dana-notified",
		who: "dana",
		size: [800, 800],
		alt: "Dana kneeling in a small front garden, repotting a plant, pausing to smile at a phone held in a gardening glove",
		text: "Seven hundred metres away, Dana is repotting a fern.",
	},
	{
		notice: "request",
		who: "dana",
		text: "Not opened within five minutes, or notifications turned off? The same news arrives by email.",
	},
	{
		screen: "request",
		who: "dana",
		heading: "Dana says yes",
		text: "Accept or decline, with no explanation owed either way.",
		alt: "The request on Dana's phone: Sam is waiting for an answer, Sam's note about bin day, and the Accept and Decline buttons",
	},
	{
		scene: "dana-shelves",
		who: "dana",
		small: true,
		size: [800, 800],
		alt: "Dana on a step stool in a hallway lined floor to ceiling with books, blowing the dust off one pulled from a high shelf",
		text: "Dana knows exactly where it is.",
	},
	{ notice: "accepted", who: "sam" },
	{
		screen: "pick-time",
		who: "sam",
		heading: "Sam picks a time",
		text: "Each of them has said when they are usually free. The grid marks the times that suit both.",
		alt: "The loan on Sam's phone: a grid of the coming days, morning, afternoon and evening, with one morning chosen for the handoff",
	},
	{ notice: "proposed", who: "dana" },
	{
		screen: "confirm-time",
		who: "dana",
		heading: "Dana confirms",
		text: "One tap, or another time if this one does not suit.",
		alt: "The loan on Dana's phone: the time Sam proposed, links to add it to a calendar, and the Confirm and Suggest another buttons",
	},
	{
		notice: "agreed",
		who: "sam",
		text: "Only now is Sam told where to go. The meeting place is shown to the borrower of an agreed handoff and to nobody else.",
	},
	{ time: "handoff" },
	{
		scene: "sam-walks",
		who: "both",
		wide: true,
		size: [1200, 800],
		alt: "Sam walking along the pavement of the terraced street on a bright morning, a tote bag on one shoulder, looking up at the front doors",
		text: "Sam goes looking for the green door. On this street they are all green.",
	},
	{
		scene: "handover",
		who: "both",
		wide: true,
		size: [1200, 800],
		alt: "At a front garden gate, Dana hands a book to Sam over a low brick wall, each with a phone in the other hand, both smiling",
		text: "It is the first conversation Sam has had on this street.",
	},
	{
		pair: [
			{
				screen: "read-code",
				who: "dana",
				heading: "Dana reads out a code",
				text: "Six characters, shown to the lender only.",
				alt: "The loan on Dana's phone: the agreed time, where to meet, and a six-character handoff code to read out to the borrower",
			},
			{
				screen: "type-code",
				who: "sam",
				heading: "Sam types it in",
				text: "From this tap the book is on loan, and three weeks start counting.",
				alt: "The loan on Sam's phone: where to meet, the handoff code typed into its box, and the Confirm handoff button",
			},
		],
	},
	{
		scene: "hands",
		who: "both",
		small: true,
		size: [800, 800],
		alt: "Close up over a brick wall: Dana's hands in cardigan cuffs passing a red book to Sam's hands in striped sleeves, flowers around them",
		text: "No assistant can do this part. Somebody has to be there.",
	},
	{
		screen: "on-loan",
		who: "sam",
		heading: "On loan",
		text: "Day one, due in twenty-one. The two of them can write to each other on the loan; that thread is deleted 90 days after the book comes home.",
		alt: "Sam's loans on the phone: The Bin Day Murders from Dana, on loan, day 1, due in 21 days, with a button to arrange the return",
	},
	{
		scene: "two-am",
		who: "sam",
		size: [800, 800],
		alt: "Sam sitting up in bed at night, reading wide-eyed with the duvet pulled up, while outside the window a fox sits on a wheelie bin",
		text: "Chapter nine, two in the morning. Sam has stopped trusting the recycling.",
	},
	{
		scene: "bin-day",
		who: "sam",
		small: true,
		size: [800, 800],
		alt: "Sam in a dressing gown and slippers, the book under one arm, wheeling a bin to the kerb and eyeing the neighbour's bin with suspicion",
		text: "Thursday.",
	},
	{ time: "later" },
	{
		scene: "sam-reads",
		who: "sam",
		size: [800, 800],
		alt: "Sam reading in an armchair by a window, feet up, a cat asleep on the armrest and a phone lit up on the side table",
		text: "Two chapters to go.",
	},
	{ notice: "due-soon", who: "sam" },
	{
		screen: "due-soon",
		who: "sam",
		heading: "A reminder, never a fine",
		text: "One reminder as the date comes near, and one more if it passes. There are no fines, and nothing is blocked.",
		alt: "Sam's loans on the phone: The Bin Day Murders from Dana, on loan, day 20, due in 2 days, with a button to arrange the return",
	},
	{
		scene: "return",
		who: "both",
		wide: true,
		size: [1200, 800],
		alt: "Sam at the green front door handing the book back to Dana along with a jar of jam, Dana laughing in the doorway with a mug",
		text: "Sam brings it back a day early, with a jar of plum jam.",
	},
	{
		scene: "tea",
		who: "both",
		wide: true,
		size: [1200, 800],
		alt: "Dana and Sam laughing over mugs of tea and toast at a small kitchen table, the book between them and a cat on the windowsill",
		text: "Dana puts the kettle on. Who did it is discussed at some length.",
	},
	{
		scene: "shelf-gap",
		who: "dana",
		small: true,
		size: [800, 800],
		alt: "Dana's hand in a cardigan cuff sliding the red book back into the one gap on a crowded bookshelf",
		text: "Back in its gap.",
	},
	{
		screen: "back-on-shelf",
		who: "dana",
		heading: "On the shelf again",
		text: "Dana marks it returned, and the book is free for the next neighbour who asks.",
		alt: "Dana's own shelf on the phone: her books in a list, The Bin Day Murders among them and available again",
	},
	{
		scene: "sam-adds",
		who: "sam",
		size: [800, 800],
		alt: "Sam kneeling by an open moving box of books, holding one up and photographing it with a phone, a row of books now on the shelf behind",
		text: "That evening Sam finds the box of books and opens it. Three of them are on the street's shelves by bedtime.",
	},
];
