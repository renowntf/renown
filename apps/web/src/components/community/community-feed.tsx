// The feed of the community goal: every hit, repair, order and vote, in the
// Administrator's voice.

import { communityVoiceLine, describeCommunityEvent } from "@renown/game-data";

import { CommunityCard } from "./community-card";
import { ago, fmt, isHeal, KIND_MARK } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

/** The latest 18 events. */
export function Feed({
	entry,
	now,
}: {
	entry: CommunityGoalEntry;
	now: number;
}) {
	const { definition, state } = entry;
	const events = state.events.slice(0, 18);
	return (
		<CommunityCard className="cg-feed" id="cg-feed" title="Field reports">
			{events.length === 0 ? (
				<p className="cg-note">Nothing yet.</p>
			) : (
				<ol className="cg-feed__list">
					{events.map((event) => {
						const voice = communityVoiceLine(definition, event);
						const heal = isHeal(event);
						const kind =
							event.kind === "objective-missed" && !definition.penaltyName
								? "Missed"
								: (KIND_MARK[event.kind] ?? "");
						return (
							<li
								className={`cg-event is-${event.kind}`}
								key={`${event.at}-${event.kind}-${event.objectiveKey ?? ""}`}
							>
								<span className="cg-event__mark">{kind}</span>
								<div className="cg-event__body">
									<p>
										{describeCommunityEvent(
											definition,
											event,
											state.objectives
										)}
									</p>
									{voice ? (
										<blockquote className="cg-event__voice">
											<p>{voice.line}</p>
											<cite>{voice.by}</cite>
										</blockquote>
									) : null}
								</div>
								<span className="cg-event__side">
									{event.amount > 0 ? (
										<b className={heal ? "is-heal" : "is-hit"}>
											{heal ? "+" : "-"}
											{fmt(event.amount)}
										</b>
									) : null}
									<time dateTime={event.at}>{ago(event.at, now)}</time>
								</span>
							</li>
						);
					})}
				</ol>
			)}
		</CommunityCard>
	);
}
