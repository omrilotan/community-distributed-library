/** What the app needs to know about a language besides its words. */
export interface Meta {
	/** The language's name in itself, as the language switch shows it. */
	name: string;
	dir: "ltr" | "rtl";
}

export const meta: Meta = { name: "English", dir: "ltr" };
