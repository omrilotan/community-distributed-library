import { core } from "../../../../../lib/core.ts";
import { settled } from "../../../../../lib/form-reply.ts";

/** "Take this one": the offer becomes a loan, and the asker lands on it. */
export async function POST(
	request: Request,
	{ params }: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await params;
	const form = await request.formData();
	const offerId = String(form.get("offerId") ?? "");
	const { status, body } = await core<{ loanId: string }>(
		`/v1/asks/${encodeURIComponent(id)}/offers/${encodeURIComponent(offerId)}/take`,
		{ method: "POST", body: "{}" },
	);
	return settled(
		status,
		201,
		`/loans/${encodeURIComponent(body.loanId)}`,
		"/loans?error=offer#asks",
	);
}
