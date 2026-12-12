import { core } from "../../lib/core.ts";
import { clearedSessionCookie } from "../../lib/session.ts";
import { seeOther } from "../../lib/form-reply.ts";

export async function POST(): Promise<Response> {
	await core("/v1/auth/logout", { method: "POST" }).catch(() => null);
	return seeOther("/login", { "set-cookie": clearedSessionCookie() });
}
