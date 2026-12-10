// The one way an account or security email is made: a body (the template's
// component, rows of kit blocks) and the account frame around it. Every
// account template is a `defineAccountEmail` call, so subject, preheader,
// tag, reason and footer are always handled the same way.

import type { Part } from "../../kit";
import { accountShell } from "../../layout";
import type { AccountEmailContext, RenderedEmail } from "../../types";

export interface AccountEmailSpec<Data> {
	body: (data: Data, ctx: AccountEmailContext) => Part;
	/** Stable template id, for logs and idempotency keys. */
	id: string;
	/** The hidden line inbox lists show after the subject. */
	preheader: (data: Data, ctx: AccountEmailContext) => string;
	/** One sentence in the footer: why this person got this email. */
	reason: (data: Data) => string;
	/** Link the security page in the footer. Default true. */
	securityFooter?: boolean;
	subject: (data: Data) => string;
	/** Orange label in the header, right side. */
	tag: string;
}

export interface AccountEmail<Data> {
	/** The body rows alone, to compose or test. */
	body: (data: Data, ctx: AccountEmailContext) => Part;
	id: string;
	/** The finished email: { subject, preheader, html, text }. */
	render: (data: Data, ctx: AccountEmailContext) => RenderedEmail;
}

export function defineAccountEmail<Data>(
	spec: AccountEmailSpec<Data>
): AccountEmail<Data> {
	return {
		body: spec.body,
		id: spec.id,
		render: (data, ctx) =>
			accountShell(
				{
					body: spec.body(data, ctx),
					preheader: spec.preheader(data, ctx),
					reason: spec.reason(data),
					subject: spec.subject(data),
					tag: spec.tag,
				},
				ctx,
				{ security: spec.securityFooter ?? true }
			),
	};
}
