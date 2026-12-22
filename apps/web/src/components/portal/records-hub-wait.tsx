// The Records hub while the API has not answered: the strip of totals
// (records-totals.tsx) and the row of views (records-parts.tsx) at their own
// size, so the wall of maps under them keeps its place when they land.

import { SkelBar, SkelFrame } from "../skeleton-bars";

import "../../styles/map-stats.css";

/** The strip's own labels, so each wraps as it will. */
const TOTALS = [
	"Played, all mercs",
	"Mercs deployed",
	"Robots scrapped",
	"Tanks busted",
	"Waves cleared",
	"Missions cleared",
	"Runs fought",
] as const;

const TAB_BARS = ["84px", "118px", "112px", "146px", "128px"] as const;

export function RecordsBriefWait() {
	return (
		<SkelFrame className="rn-brief rc-brief" label="Fetching the totals">
			<div aria-hidden="true" className="mp-section ms">
				<div className="mp-title">All of Renown</div>
				<ul className="ms-strip">
					{TOTALS.map((label) => (
						<li key={label}>
							<SkelBar width="72px" />
							<span>{label}</span>
						</li>
					))}
				</ul>
			</div>
		</SkelFrame>
	);
}

export function RecordsTabsWait() {
	return (
		<div aria-hidden="true" className="rn-picks rc-views rc-views--wait">
			{TAB_BARS.map((width) => (
				<SkelBar className="rc-pick" key={width} width={width} />
			))}
		</div>
	);
}
