import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SecuritySheet } from "@/components/security/security-sheet";
import { wiredSecurityPage } from "@/lib/security-settings";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Two-step sign-in, passkeys, devices, email and password.",
	noIndex: true,
	path: "/account/security",
	title: "Security",
});

/**
 * 404 until the flag is on (lib/security-settings.ts). The wired page reads
 * the session in the browser, as /account does: the web server cannot read
 * the API's session cookie (R-32), so a server-side check here would send
 * every signed-in player to /login.
 */
export default function SecurityPage() {
	const Wired = wiredSecurityPage;
	if (!Wired) {
		notFound();
	}
	return (
		<SecuritySheet>
			<Wired />
		</SecuritySheet>
	);
}
