// EXAMPLE DATA ONLY, for previews and tests of the account emails. Made-up
// codes and links. Never send these to a real person; a real test send goes
// only to success@simulator.amazonses.com.

import type { AccountEmailData, AccountEmailId } from "./account";
import type { AccountEmailContext } from "./types";

export const ACCOUNT_EXAMPLE_CONTEXT: AccountEmailContext = {
	recipientName: "Pootis Pete",
	securityUrl: "/dashboard/security",
	siteUrl: "https://renown.tf",
};

const AT = "2026-12-06T07:04:00Z";
const ADDRESS = "pete@example.org";

export const ACCOUNT_EMAIL_EXAMPLES: {
	[Id in AccountEmailId]: AccountEmailData<Id>;
} = {
	"account-deleted": { deletedAt: AT },
	"email-change-notice": {
		newEmail: "pootis.pete@example.net",
		requestedAt: AT,
	},
	"email-change-verify": {
		expiresInMinutes: 60,
		newEmail: "pootis.pete@example.net",
		verifyUrl: "https://api.renown.tf/api/auth/verify-email?token=EXAMPLE",
	},
	"magic-link": {
		expiresInMinutes: 5,
		signInUrl: "https://api.renown.tf/api/auth/magic-link/verify?token=EXAMPLE",
	},
	"new-sign-in": {
		device: "Firefox on Windows",
		method: "Email and password",
		place: "Berlin, Germany",
		signedInAt: AT,
	},
	"password-changed": { changedAt: AT, device: "Chrome on Android" },
	"password-reset": {
		expiresInMinutes: 60,
		resetUrl: "https://renown.tf/reset-password?token=EXAMPLE",
	},
	"sign-in-code": { code: "482913", expiresInMinutes: 5 },
	"two-factor-code": { code: "730215", expiresInMinutes: 5 },
	"verify-email": {
		email: ADDRESS,
		expiresInMinutes: 60,
		verifyUrl: "https://api.renown.tf/api/auth/verify-email?token=EXAMPLE",
	},
	"verify-email-code": { code: "195274", email: ADDRESS, expiresInMinutes: 10 },
};
