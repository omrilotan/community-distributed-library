import { core } from "../../../../lib/core.ts";
import { safePath } from "../../../../lib/safe-path.ts";
import { settled } from "../../../../lib/form-reply.ts";

/** Leave the queue. `back` says where to return to. */
export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const form = await request.formData();
	const back = safePath(form.get("back"), "/loans");
	const { status } = await core(`/v1/waitlist/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
	return settled(status, 204, back, `${back}?error=1`);
}
