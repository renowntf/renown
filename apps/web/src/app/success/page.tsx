import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SoloFrame } from "@/components/portal/solo-frame";
import { pageMeta } from "@/lib/site";

// The PAID stamp that slams down on arrival.
import "../../styles/purchase.css";

export const metadata: Metadata = pageMeta({
	description: "Your Mann Co. receipt.",
	noIndex: true,
	path: "/success",
	title: "Receipt",
});

export default async function SuccessPage({
	searchParams,
}: {
	searchParams: Promise<{ checkout_id?: string | string[] }>;
}) {
	const params = await searchParams;
	const checkout_id =
		typeof params.checkout_id === "string" ? params.checkout_id.trim() : "";
	// The receipt is for the order the checkout sends back. Without one there
	// is nothing to show, so the address leads to the store.
	if (!checkout_id) {
		redirect("/mann-co");
	}

	return (
		<SoloFrame kicker="Mann Co. store">
			<section className="rn-paper rn-form">
				<p className="rn-eyebrow">Receipt</p>
				<h1>Paid in full</h1>
				<span className="rn-stamp pfx-stamp-slam">Paid</span>
				<p>
					Thank you. Your order is on your Steam account now, and it shows in
					the game the next time you join a server.
				</p>
				<div className="rn-form__fact">
					<span>Order</span>
					<b title={checkout_id}>{checkout_id}</b>
				</div>
				<Link className="rn-btn rn-btn--go" href="/mann-co">
					Back to the store
				</Link>
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
