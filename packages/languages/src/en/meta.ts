/** What the app needs to know about a language besides its words. */
export interface Meta {
	/** The language's name in itself. */
	name: string;
	dir: "ltr" | "rtl";
	/**
	 * The script it is written in. The app's font has Latin and Hebrew; a
	 * language in another script is read in the device's own fonts.
	 */
	script: "latin" | "hebrew" | "other";
}

export const meta: Meta = { name: "English", dir: "ltr", script: "latin" };
