import { core } from "../../../../../lib/core.ts";
import { settled } from "../../../../../lib/form-reply.ts";

/** Withdraw an invite that has not been used. */
export async function POST(
	_request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const { status } = await core(
		`/v1/me/invites/${encodeURIComponent(id)}/revoke`,
		{ method: "POST" },
	);
	return settled(status, 204, "/settings?withdrawn=1", "/settings?error=1");
}
