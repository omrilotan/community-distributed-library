import { core } from "../../../../../lib/core.ts";
import { settled } from "../../../../../lib/form-reply.ts";

export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const form = await request.formData();
	const { status } = await core(
		`/v1/loans/${encodeURIComponent(id)}/messages`,
		{
			method: "POST",
			body: JSON.stringify({ body: String(form.get("body") ?? "") }),
		},
	);
	const back = `/loans/${encodeURIComponent(id)}`;
	return settled(status, 201, back, `${back}?error=1`);
}
