import { env } from "cloudflare:workers";

/** The address that reaches a person, and that the library writes from. */
export function contactAddress(): string {
	return (env as unknown as { FROM_ADDRESS?: string }).FROM_ADDRESS ?? "";
}
