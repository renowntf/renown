import type { Metadata } from "next";

import { SoloFrame } from "@/components/portal/solo-frame";
import { PrivateServerScreen } from "@/components/private-server/private-server-screen";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Your private server, and the ones other mercs let you on.",
	noIndex: true,
	path: "/private",
	title: "Private server",
});

export default function PrivateServerPage() {
	return (
		<SoloFrame testId="private-page">
			<PrivateServerScreen />
		</SoloFrame>
	);
}
