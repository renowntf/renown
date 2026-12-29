import { PLAYER_MISSION_ID } from "@renown/game-data";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SoloFrame } from "@/components/portal/solo-frame";
import {
	NoSharedMission,
	SharedMission,
	SharedMissionAway,
} from "@/components/workshop/shared-mission";
import { loadSharedMission, NO_SUCH_MISSION } from "@/lib/shared-mission";
import { pageMeta } from "@/lib/site";
import { sharedMissionHref } from "@/lib/workshop-links";

import "../../../styles/workshop.css";

// A mission a player shared, on its own page. Players write its name and
// description, so search engines do not list it; everyone with the link can
// open it. One that was taken back or taken down says so here.

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { id } = await params;
	const answer = PLAYER_MISSION_ID.test(id)
		? await loadSharedMission(id)
		: NO_SUCH_MISSION;
	const shared = answer === NO_SUCH_MISSION ? null : answer;
	return pageMeta({
		description: shared
			? shared.mission.description ||
				`A Mann vs. Machine mission by ${shared.maker.name}, made in Renown's Mission workshop.`
			: "A Mann vs. Machine mission from Renown's Mission workshop.",
		noIndex: true,
		path: sharedMissionHref(encodeURIComponent(id)),
		siteCard: false,
		title: shared?.mission.title ?? "Shared mission",
	});
}

export default async function SharedMissionPage({ params }: Params) {
	const { id } = await params;
	if (!PLAYER_MISSION_ID.test(id)) {
		notFound();
	}
	const shared = await loadSharedMission(id);
	return (
		<SoloFrame kicker="Mission workshop" testId="shared-mission-page">
			<Shown answer={shared} id={id} />
		</SoloFrame>
	);
}

function Shown({
	answer,
	id,
}: {
	answer: Awaited<ReturnType<typeof loadSharedMission>>;
	id: string;
}) {
	if (answer === null) {
		return <SharedMissionAway />;
	}
	return answer === NO_SUCH_MISSION ? (
		<NoSharedMission id={id} />
	) : (
		<SharedMission shared={answer} />
	);
}
