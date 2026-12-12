import { core } from "../../../../../../lib/core.ts";
import { settled } from "../../../../../../lib/form-reply.ts";

export async function POST(
	_request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const { status } = await core(
		`/v1/admin/invites/${encodeURIComponent(id)}/revoke`,
		{
			method: "POST",
		},
	);
	return settled(status, 204, "/admin/invites", "/admin/invites?error=1");
}
