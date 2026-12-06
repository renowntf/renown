import type { ComponentType } from "react";

/**
 * The security page, wired to Better Auth. The sections in
 * components/security take their data and handlers as props and make no
 * auth calls; the component that loads the session and passes them is set
 * here once two-factor, passkeys and the session list exist on the server.
 * While this is null, /dashboard/security answers 404 and the account page
 * shows no link to it, so nothing half-working reaches renown.tf.
 */
export const wiredSecurityPage: ComponentType | null = null;

/** Whether the security page and its link on the account page are live. */
export function securitySettingsLive(): boolean {
	return wiredSecurityPage !== null;
}
