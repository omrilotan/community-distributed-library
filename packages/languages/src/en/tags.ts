/**
 * The tags and tag groups every library starts with, by name: a group by its
 * id ("genre"), a tag by its slug ("genre:poetry"). Their rows in a library's
 * database carry an English and a Hebrew label; a language added later has
 * none there, and is read from here. A tag a moderator made is not listed: its
 * labels are whatever the moderator wrote.
 */
export const tags = {
	language: "Language",
	audience: "Audience",
	genre: "Genre",
	category: "Category",
	"language:he": "Hebrew",
	"language:en": "English",
	"language:other": "Another language",
	"audience:children": "Children",
	"audience:teen": "Teens",
	"audience:adult": "Adults",
	"genre:fiction": "Fiction",
	"genre:nonfiction": "Non-fiction",
	"genre:poetry": "Poetry",
	"genre:comics": "Comics",
	"genre:religion": "Religion",
	"genre:reference": "Reference",
	"genre:cooking": "Cooking",
	"genre:biography": "Biography",
	"category:tools": "Tools",
	"category:garden": "Garden",
	"category:camping": "Camping",
	"category:party": "Parties and events",
	"category:kitchen": "Kitchen",
	"category:bikes": "Bikes",
	"category:sport": "Sport and outdoors",
	"category:kids": "Children",
	"category:home": "Home",
};

export type Tags = Record<keyof typeof tags, string>;
