import { cookies } from "next/headers";
import type { Locale } from "./i18n.ts";

/**
 * The language this visit is read in. The proxy has already settled the
 * cookie against what the library offers (proxy.ts), so a page takes it as
 * it finds it.
 */
export async function readerLocale(): Promise<Locale> {
	return ((await cookies()).get("locale")?.value ?? "en") as Locale;
}
