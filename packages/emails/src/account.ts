// The account and security emails, by id. Better Auth hooks (phase B) call
// the `render*` helpers directly; this registry is for previews, tests and
// any sender that picks a template by id.

import { accountDeleted } from "./templates/account/account-deleted";
import type { AccountEmail } from "./templates/account/define";
import { emailChangeNotice } from "./templates/account/email-change-notice";
import { emailChangeVerify } from "./templates/account/email-change-verify";
import { magicLink } from "./templates/account/magic-link";
import { newSignIn } from "./templates/account/new-sign-in";
import { passwordChanged } from "./templates/account/password-changed";
import { passwordReset } from "./templates/account/password-reset";
import { signInCode } from "./templates/account/sign-in-code";
import { twoFactorCode } from "./templates/account/two-factor-code";
import { verifyEmail } from "./templates/account/verify-email";
import { verifyEmailCode } from "./templates/account/verify-email-code";
import type { AccountEmailContext, RenderedEmail } from "./types";

export const ACCOUNT_EMAIL_TEMPLATES = {
	"account-deleted": accountDeleted,
	"email-change-notice": emailChangeNotice,
	"email-change-verify": emailChangeVerify,
	"magic-link": magicLink,
	"new-sign-in": newSignIn,
	"password-changed": passwordChanged,
	"password-reset": passwordReset,
	"sign-in-code": signInCode,
	"two-factor-code": twoFactorCode,
	"verify-email": verifyEmail,
	"verify-email-code": verifyEmailCode,
};

export type AccountEmailId = keyof typeof ACCOUNT_EMAIL_TEMPLATES;

export type AccountEmailData<Id extends AccountEmailId> =
	(typeof ACCOUNT_EMAIL_TEMPLATES)[Id] extends AccountEmail<infer Data>
		? Data
		: never;

export const ACCOUNT_EMAIL_IDS = Object.keys(
	ACCOUNT_EMAIL_TEMPLATES
) as AccountEmailId[];

/** Render any account email by id. */
export function renderAccountEmail<Id extends AccountEmailId>(
	id: Id,
	data: AccountEmailData<Id>,
	ctx: AccountEmailContext
): RenderedEmail {
	const template = ACCOUNT_EMAIL_TEMPLATES[id] as AccountEmail<
		AccountEmailData<Id>
	>;
	return template.render(data, ctx);
}
