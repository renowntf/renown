// What hurts the community goal's boss: every damage source, what each hit
// is worth and what it has dealt, then the bonus hits.

import { communityMissionName } from "@renown/game-data";

import { CommunityCard, ShareFill } from "./community-card";
import { fmt, hitLabel } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

export function DamageReport({ entry }: { entry: CommunityGoalEntry }) {
	const { definition, state } = entry;
	const rows = Object.entries(state.bySource).sort(
		(a, b) => b[1].damage - a[1].damage
	);
	const top = rows[0]?.[1].damage ?? 1;
	const featured = Object.values(state.featured).flat();
	return (
		<CommunityCard className="cg-damage" id="cg-damage" title="What hurts it">
			<table className="cg-table">
				<thead>
					<tr>
						<th scope="col">Source</th>
						<th scope="col">Each</th>
						<th scope="col">So far</th>
					</tr>
				</thead>
				<tbody>
					{definition.sources.map((source) => {
						const total = state.bySource[source.id];
						return (
							<tr key={source.id}>
								<th scope="row">
									{source.label}
									{source.rotate && featured.length > 0 ? (
										<small>
											This week: {featured.map(communityMissionName).join(", ")}
										</small>
									) : null}
								</th>
								<td>{fmt(source.weight)}</td>
								<td>
									<ShareFill
										className="cg-table__bar"
										share={(total?.damage ?? 0) / top}
									/>
									{fmt(total?.damage ?? 0)}
								</td>
							</tr>
						);
					})}
					{rows
						.filter(
							([id]) => !definition.sources.some((source) => source.id === id)
						)
						.map(([id, total]) => (
							<tr key={id}>
								<th scope="row">{hitLabel(definition, id)}</th>
								<td>Bonus</td>
								<td>
									<ShareFill
										className="cg-table__bar"
										share={total.damage / top}
									/>
									{fmt(total.damage)}
								</td>
							</tr>
						))}
				</tbody>
			</table>
			<p className="cg-note">
				Orders filled:{" "}
				{fmt(state.objectives.filter((o) => o.status === "done").length)}.
				Repaired by the hour: {fmt(state.repaired)} HP. Repaired by missed
				orders: {fmt(state.penalties)} HP.
			</p>
		</CommunityCard>
	);
}
