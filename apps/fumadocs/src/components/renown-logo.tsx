import Link from "next/link";

import { MAIN_SITE_URL } from "@/lib/layout.shared";

/*
 * The RENOWN.TF wordmark from the renown.tf masthead (apps/web .rn-logo):
 * TF2 Build, cream with an orange ".tf", a thick brown stroke and stacked hard
 * shadows, tilted, with the red kicker tab above it. As on Ryu's docs, the
 * wordmark goes to the main site and the kicker ("Field manual") is this
 * site's home.
 */
export function RenownLogo({
	kicker = "Field manual",
	size = "md",
}: {
	kicker?: string;
	size?: "md" | "sm";
}) {
	return (
		<span className={size === "sm" ? "rn-logo rn-logo--sm" : "rn-logo"}>
			<Link className="rn-logo__kicker" href="/">
				{kicker}
			</Link>
			<a
				aria-label="Renown.tf, back to the main site"
				className="rn-logo__word"
				href={MAIN_SITE_URL}
			>
				Renown<b>.tf</b>
			</a>
		</span>
	);
}
