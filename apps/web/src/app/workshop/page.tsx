import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import { SoloFrame } from "@/components/portal/solo-frame";
import { WorkshopHome } from "@/components/workshop/workshop-home";
import { pageMeta } from "@/lib/site";
import { WORKSHOP_HREF } from "@/lib/site-links";

import "../../styles/workshop.css";

const TITLE = "Mission workshop";

export const metadata: Metadata = pageMeta({
	description:
		"Make your own Mann vs. Machine mission: pick a map, set the money and the waves, choose the robots, see each wave live, and download it as a TF2 .pop file.",
	path: WORKSHOP_HREF,
	title: TITLE,
});

// The signed-in player's own missions (components/workshop). The page is the
// same for everyone; what is theirs comes from the API in the browser.
export default function WorkshopPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: TITLE, path: WORKSHOP_HREF },
				]}
			/>
			<SoloFrame kicker="Gray Mann's drawing board" testId="workshop-page">
				<WorkshopHome />
			</SoloFrame>
		</>
	);
}
