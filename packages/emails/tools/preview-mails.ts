// Every mail Renown has, with example data, and the writer that puts one in a
// folder to look at. Nothing here can send: it only renders and writes files.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	ACCOUNT_EMAIL_EXAMPLES,
	ACCOUNT_EMAIL_TEMPLATES,
	ACCOUNT_EXAMPLE_CONTEXT,
	EMAIL_EXAMPLE_VARIANTS,
	EMAIL_EXAMPLES,
	EMAIL_TEMPLATES,
	type EmailContext,
	EXAMPLE_CONTEXT,
	type RenderedEmail,
} from "../src/index";

type AnyRender = (data: unknown, ctx: EmailContext) => RenderedEmail;

export interface PreviewMail {
	name: string;
	render: () => RenderedEmail;
}

function lifecycleJob(name: string, id: string, data: unknown): PreviewMail {
	const render = (EMAIL_TEMPLATES as Record<string, { render: AnyRender }>)[id]
		?.render;
	if (!render) {
		throw new Error(`No template ${id}`);
	}
	return { name, render: () => render(data, EXAMPLE_CONTEXT) };
}

/** Every mail Renown has: each template, its variants, the account mails. */
export const PREVIEW_MAILS: PreviewMail[] = [
	...Object.entries(EMAIL_EXAMPLES).map(([id, data]) =>
		lifecycleJob(id, id, data)
	),
	...Object.entries(EMAIL_EXAMPLE_VARIANTS).map(([name, v]) =>
		lifecycleJob(name, v.id, v.data)
	),
	...Object.entries(ACCOUNT_EMAIL_TEMPLATES).map(([id, template]) => ({
		name: `account-${id}`,
		render: () =>
			(
				template.render as (
					d: unknown,
					c: typeof ACCOUNT_EXAMPLE_CONTEXT
				) => RenderedEmail
			)(
				ACCOUNT_EMAIL_EXAMPLES[id as keyof typeof ACCOUNT_EMAIL_EXAMPLES],
				ACCOUNT_EXAMPLE_CONTEXT
			),
	})),
];

/** Writes <name>.html and <name>.txt (subject, preheader, plain text). */
export function writeMail(outDir: string, name: string, mail: RenderedEmail) {
	writeFileSync(join(outDir, `${name}.html`), mail.html);
	writeFileSync(
		join(outDir, `${name}.txt`),
		`Subject: ${mail.subject}\nPreheader: ${mail.preheader}\n\n${mail.text}\n`
	);
}
