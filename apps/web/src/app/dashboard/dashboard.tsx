"use client";

import { authClient } from "@/lib/auth-client";

export default function Dashboard({
	customerState,
}: {
	customerState: ReturnType<typeof authClient.customer.state>;
	session: typeof authClient.$Infer.Session;
}) {
	const hasPass = (customerState?.activeSubscriptions?.length ?? 0) > 0;

	return (
		<>
			<div className="rn-form__fact">
				<span>Renown Pass</span>
				<b>{hasPass ? "Active" : "Not active"}</b>
			</div>
			{hasPass ? (
				<button
					className="rn-btn"
					onClick={async () => await authClient.customer.portal()}
					type="button"
				>
					Manage the pass
				</button>
			) : (
				<button
					className="rn-btn rn-btn--go"
					onClick={async () =>
						await authClient.checkout({ slug: "renown-pass" })
					}
					type="button"
				>
					Get the Renown Pass
					<small>Cosmetic only</small>
				</button>
			)}
		</>
	);
}
