// @renown/emails: the HTML and plain-text templates for every Renown email.
//
// Pure functions, no dependencies, no sending. Each template takes its data
// and an EmailContext and returns { subject, preheader, html, text }.
// Delivery lives apart in @renown/emails/send (useSend, retry, idempotency);
// the caller owns opt-in and per-recipient limits.

import { achievement } from "./templates/achievement";
import { birthday } from "./templates/birthday";
import { confirmEmail } from "./templates/confirm-email";
import { enlisted } from "./templates/enlisted";
import { monthlyReport } from "./templates/monthly-report";
import { partyInvite } from "./templates/party-invite";
import { receipt } from "./templates/receipt";
import { referralCredit } from "./templates/referral-credit";
import { seasonRecap } from "./templates/season-recap";
import { serversOpen } from "./templates/servers-open";
import type { EmailContext, RenderedEmail } from "./types";

export type EmailKind = "transactional" | "recurring";

export interface EmailTemplateEntry<Data> {
	description: string;
	id: string;
	kind: EmailKind;
	/** The preference this mail belongs to, for opt-out checks. */
	preference:
		| "account"
		| "orders"
		| "squad"
		| "recruitment"
		| "birthday"
		| "achievements"
		| "monthly"
		| "season";
	render: (data: Data, ctx: EmailContext) => RenderedEmail;
}

function entry<Data>(e: EmailTemplateEntry<Data>): EmailTemplateEntry<Data> {
	return e;
}

export const EMAIL_TEMPLATES = {
	achievement: entry({
		description: "New coin, medal or title, or a digest of several.",
		id: "achievement",
		kind: "transactional",
		preference: "achievements",
		render: achievement,
	}),
	birthday: entry({
		description: "Birthday gift crate is ready.",
		id: "birthday",
		kind: "transactional",
		preference: "birthday",
		render: birthday,
	}),
	"confirm-email": entry({
		description:
			"Confirm the address a merc typed in (Steam gives none). Button, code fallback, expiry.",
		id: "confirm-email",
		kind: "transactional",
		preference: "account",
		render: confirmEmail,
	}),
	enlisted: entry({
		description:
			"Welcome to the list: recruit number, call-up link, ways to bank XP before day one.",
		id: "enlisted",
		kind: "transactional",
		preference: "account",
		render: enlisted,
	}),
	"monthly-report": entry({
		description:
			"The merc's month in Mann vs. Machine, with a quiet-month variant.",
		id: "monthly-report",
		kind: "recurring",
		preference: "monthly",
		render: monthlyReport,
	}),
	"party-invite": entry({
		description:
			"A friend invited you to a squad: mission, map, squad, join link.",
		id: "party-invite",
		kind: "transactional",
		preference: "squad",
		render: partyInvite,
	}),
	receipt: entry({
		description:
			"Mann Co. receipt. Australium bars for TF2 items, dollars only for passes and subscriptions.",
		id: "receipt",
		kind: "transactional",
		preference: "orders",
		render: receipt,
	}),
	"referral-credit": entry({
		description: "A friend answered your call-up: XP banked, next milestone.",
		id: "referral-credit",
		kind: "transactional",
		preference: "recruitment",
		render: referralCredit,
	}),
	"season-recap": entry({
		description:
			"End of season recap and the new season announcement (recap: null for announcement only).",
		id: "season-recap",
		kind: "recurring",
		preference: "season",
		render: seasonRecap,
	}),
	"servers-open": entry({
		description: "Play is open, for mercs who asked to be told. Sent once.",
		id: "servers-open",
		kind: "transactional",
		preference: "account",
		render: serversOpen,
	}),
};

export type EmailTemplateId = keyof typeof EMAIL_TEMPLATES;

export type EmailData<Id extends EmailTemplateId> = Parameters<
	(typeof EMAIL_TEMPLATES)[Id]["render"]
>[0];

export const EMAIL_TEMPLATE_IDS = Object.keys(
	EMAIL_TEMPLATES
) as EmailTemplateId[];

/** Render any template by id. */
export function renderEmail<Id extends EmailTemplateId>(
	id: Id,
	data: EmailData<Id>,
	ctx: EmailContext
): RenderedEmail {
	const render = EMAIL_TEMPLATES[id].render as (
		d: EmailData<Id>,
		c: EmailContext
	) => RenderedEmail;
	return render(data, ctx);
}

export {
	ACCOUNT_EMAIL_IDS,
	ACCOUNT_EMAIL_TEMPLATES,
	type AccountEmailData,
	type AccountEmailId,
	renderAccountEmail,
} from "./account";
export {
	ACCOUNT_EMAIL_EXAMPLES,
	ACCOUNT_EXAMPLE_CONTEXT,
} from "./account-examples";
export {
	EMAIL_EXAMPLE_VARIANTS,
	EMAIL_EXAMPLES,
	EXAMPLE_CONTEXT,
} from "./examples";
export { bars, dollars, esc, maskAddress, whenUtc } from "./kit";
export { LAYOUT_MARK } from "./layout";
export * from "./records-page";
export * from "./templates/account/account-deleted";
export type {
	AccountEmail,
	AccountEmailSpec,
} from "./templates/account/define";
export * from "./templates/account/email-change-notice";
export * from "./templates/account/email-change-verify";
export * from "./templates/account/magic-link";
export * from "./templates/account/new-sign-in";
export * from "./templates/account/password-changed";
export * from "./templates/account/password-reset";
export * from "./templates/account/sign-in-code";
export * from "./templates/account/two-factor-code";
export * from "./templates/account/verify-email";
export * from "./templates/account/verify-email-code";
export * from "./templates/achievement";
export * from "./templates/birthday";
export * from "./templates/confirm-email";
export * from "./templates/enlisted";
export * from "./templates/monthly-report";
export * from "./templates/party-invite";
export * from "./templates/receipt";
export * from "./templates/referral-credit";
export * from "./templates/season-recap";
export * from "./templates/servers-open";
export type * from "./types";
