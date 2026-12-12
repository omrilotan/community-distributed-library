import { core } from "../../../../../lib/core.ts";
import { settled } from "../../../../../lib/form-reply.ts";

/** The asker has it, or no longer needs it. */
export async function POST(
	_request: Request,
	{ params }: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await params;
	const { status } = await core(`/v1/asks/${encodeURIComponent(id)}/close`, {
		method: "POST",
		body: "{}",
	});
	return settled(status, 204, "/loans?closed=1", "/loans?error=1");
}
