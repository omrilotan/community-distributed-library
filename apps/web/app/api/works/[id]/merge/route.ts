import { core } from "../../../../../lib/core.ts";
import { safePath } from "../../../../../lib/safe-path.ts";
import { settled } from "../../../../../lib/form-reply.ts";

/** Fold this book into another. `into` is the record that survives. */
export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const form = await request.formData();
	const into = String(form.get("into") ?? "");
	const back = safePath(form.get("back"), "/");
	const { status } = await core(`/v1/works/${encodeURIComponent(id)}/merge`, {
		method: "POST",
		body: JSON.stringify({ into }),
	});
	const and = back.includes("?") ? "&" : "?";
	return settled(
		status,
		200,
		`${back}${and}merged=1`,
		`${back}${and}error=merge`,
	);
}
