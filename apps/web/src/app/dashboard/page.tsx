import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SoloFrame } from "@/components/portal/solo-frame";
import { authClient } from "@/lib/auth-client";

import Dashboard from "./dashboard";

export const metadata: Metadata = {
	title: "Account",
};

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
				<p>
					Your progress is saved to this account. The Renown Pass adds contract
					slots and cosmetics, and never power.
				</p>
				<Dashboard customerState={customerState} session={session} />
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
