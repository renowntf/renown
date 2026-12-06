import Link from "next/link";

import { RosetteMark } from "@/components/rosette-mark";
import { MAIN_SITE_URL } from "@/lib/layout.shared";

/*
 * The renown.tf logo from the main site's top bar (apps/web portal-mast
 * .rn-logo): the Rosette mark, then RENOWN.TF in TF2 Build, cream with an
 * orange ".tf", a thick brown edge and stacked hard shadows, tilted, with the
 * red plate above it. As on Ryu's docs, the mark and the word go to the main
 * site and the plate ("Field manual") is this site's home.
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
				className="rn-logo__home"
				href={MAIN_SITE_URL}
			>
				<RosetteMark className="rn-logo__mark" outlined />
				<span className="rn-logo__word">
					Renown<b>.tf</b>
				</span>
			</a>
		</span>
	);
}
