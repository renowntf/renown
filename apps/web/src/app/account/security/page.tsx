import type { Metadata } from "next";

import { SecuritySheet } from "@/components/security/security-sheet";
import { WiredSecurity } from "@/components/security/wired-security";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Two-step sign-in, recovery codes and passkeys.",
	noIndex: true,
	path: "/account/security",
	title: "Security",
});

/**
 * The page reads the session in the browser, as /account does: the web server
 * cannot read the API's session cookie (R-32), so a server-side check here
 * would send every signed-in player to /login.
 */
export default function SecurityPage() {
	return (
		<SecuritySheet>
			<WiredSecurity />
		</SecuritySheet>
	);
}
