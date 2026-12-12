import { core } from "../../../../../../lib/core.ts";
import { settled } from "../../../../../../lib/form-reply.ts";

export async function POST(
	_request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const { status } = await core(
		`/v1/admin/copies/${encodeURIComponent(id)}/retire`,
		{
			method: "POST",
		},
	);
	return settled(
		status,
		204,
		"/admin/assets?retired=1",
		"/admin/assets?error=1",
	);
}
