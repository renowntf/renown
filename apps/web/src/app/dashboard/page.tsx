import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SoloFrame } from "@/components/portal/solo-frame";
import { authClient } from "@/lib/auth-client";

import Dashboard from "./dashboard";
import { securitySettingsLive } from "@/lib/security-settings";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Your Renown account.",
	noIndex: true,
	path: "/dashboard",
	title: "Account",
});

export default async function DashboardPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect("/login");
	}

	const { data: customerState } = await authClient.customer.state({
		fetchOptions: {
			headers: await headers(),
		},
	});

	return (
		<SoloFrame>
			<section className="rn-paper rn-form">
				<p className="rn-eyebrow">Your account</p>
				<h1>{session.user.name}</h1>
				<Dashboard customerState={customerState} session={session} />
				{securitySettingsLive() ? (
					<Link className="rn-textlink" href="/dashboard/security">
						Security: two-step sign-in, passkeys, devices
					</Link>
				) : null}
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
