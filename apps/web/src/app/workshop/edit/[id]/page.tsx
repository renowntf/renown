import { PLAYER_MISSION_ID } from "@renown/game-data";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SoloFrame } from "@/components/portal/solo-frame";
import { MissionEditor } from "@/components/workshop/mission-editor";

import "../../../../styles/workshop.css";

// The editor of one mission, for its maker only: the API answers nobody else,
// so the page says nothing about the mission by itself.

export const metadata: Metadata = {
	description: "Make a Mann vs. Machine mission on Renown.",
	robots: { follow: false, index: false },
	title: "Edit a mission",
};

export default async function MissionEditPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	if (!PLAYER_MISSION_ID.test(id)) {
		notFound();
	}
	return (
		<SoloFrame kicker="Gray Mann's drawing board" testId="mission-edit-page">
			<MissionEditor id={id} key={id} />
		</SoloFrame>
	);
}
