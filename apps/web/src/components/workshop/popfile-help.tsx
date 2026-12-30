// Where the downloaded .pop file goes. No state, so both pages can draw it.

import type { PlayerMission } from "@renown/game-data";

import { docsUrl } from "@/lib/site";

export function PopfileHelp({ mission }: { mission: PlayerMission }) {
	return (
		<p className="ws-note">
			Put the file in tf/scripts/population of your own TF2 or server, then
			start {mission.map} and pick it with tf_mvm_popfile. On Renown's servers
			you start it from its shared page.{" "}
			<a className="ws-link" href={docsUrl("/docs/mission-workshop")}>
				How it works
			</a>
		</p>
	);
}
