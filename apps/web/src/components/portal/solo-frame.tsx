// The frame of every stand-alone page (sign in, run report, receipt,
// account): the same wall and TF2 menu picture as the main screens, the logo,
// and room for one sheet.

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { RosetteMark } from "../shell/rosette-mark";
import { KEY_ART_URL } from "./shared";

export function SoloFrame({
	children,
	kicker = "Mann Co. field post",
	testId,
}: {
	children: ReactNode;
	kicker?: string;
	testId?: string;
}) {
	return (
		<main className="rn-app rn-solo" data-testid={testId}>
			<div className="rn-solo__scene">
				<Image alt="" fill priority sizes="100vw" src={KEY_ART_URL} />
			</div>
			<Link
				className="rn-solo__logo"
				href="/"
			>
				<RosetteMark className="rn-logo__mark" outlined />
				<span className="rn-logo__kicker">{kicker}</span>
				<span className="rn-logo__word">
					Renown<b>.tf</b>
				</span>
				{/* Its name starts with the words on it (WCAG label in name). */}
				<span className="sr-only">, back to Play</span>
			</Link>
			<div className="rn-solo__body">{children}</div>
			<p className="rn-solo__foot">
				Renown is a fan project and is not affiliated with Valve Corporation.
			</p>
		</main>
	);
}
