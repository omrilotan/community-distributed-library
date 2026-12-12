import { core } from "../../../../../lib/core.ts";
import { settled } from "../../../../../lib/form-reply.ts";

/** Disconnect an app: revokes its token in core. */
export async function POST(
	_request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const { status } = await core(`/v1/me/tokens/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
	return settled(status, 204, "/settings?revoked=1", "/settings?error=1");
}
