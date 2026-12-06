import Link from "next/link";
import type { ReactNode } from "react";

import { SoloFrame } from "@/components/portal/solo-frame";

/** The security page's frame: the account sheet on the stand-alone wall. */
export function SecuritySheet({ children }: { children: ReactNode }) {
	return (
		<SoloFrame kicker="Mann Co. security office">
			<section
				aria-labelledby="renown-security-title"
				className="rn-paper rn-form rn-form--wide rn-security"
			>
				<p className="rn-eyebrow">Your account</p>
				<h1 id="renown-security-title">Security</h1>
				{children}
				<Link className="rn-textlink" href="/dashboard">
					Back to your account
				</Link>
			</section>
		</SoloFrame>
	);
}
