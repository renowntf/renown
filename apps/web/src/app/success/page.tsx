import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SoloFrame } from "@/components/portal/solo-frame";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Your Mann Co. order number.",
	noIndex: true,
	path: "/success",
	title: "Your order",
});

export default async function SuccessPage({
	searchParams,
}: {
	searchParams: Promise<{ checkout_id?: string | string[] }>;
}) {
	const params = await searchParams;
	const checkout_id =
		typeof params.checkout_id === "string" ? params.checkout_id.trim() : "";
	// The number is all this page knows: anybody can open the address with one,
	// so it never says that an order is paid. Without a number there is nothing
	// to show, and the address leads to the store.
	if (!checkout_id) {
		redirect("/mann-co");
	}

	return (
		<SoloFrame kicker="Mann Co. store">
			<section className="rn-paper rn-form">
				<p className="rn-eyebrow">Your order</p>
				<h1>Back from checkout</h1>
				<p>
					This page cannot see whether your payment went through. Keep the order
					number in case you need to ask about it.
				</p>
				<div className="rn-form__fact">
					<span>Order</span>
					<b className="rn-form__number">{checkout_id}</b>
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
