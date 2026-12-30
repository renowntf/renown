import type { Metadata } from "next";

import { SubmitScreen } from "@/components/creators/submit-screen";
import { SoloFrame } from "@/components/portal/solo-frame";
import { pageMeta } from "@/lib/site";

// A creator sends a Steam Workshop item and reads staff's answer
// (components/creators/submit-screen.tsx).

export const metadata: Metadata = pageMeta({
	description:
		"Send a TF2 map or another item you published on the Steam Workshop to Renown's staff.",
	path: "/creators/submit",
	title: "Submit a Workshop item",
});

export default function SubmitPage() {
	return (
		<SoloFrame kicker="Mann Co. map room" testId="submit-page">
			<SubmitScreen />
		</SoloFrame>
	);
}
