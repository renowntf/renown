// The run report while its run is fetched: the same first screen as
// run-debrief.tsx, one window high, with bars on the header plate. The page
// keeps its place when the report lands.

import { SkelLines } from "../skeleton-bars";

import "../../styles/debrief.css";

const PLATE_BARS = ["30%", "72%", "54%", "36%"] as const;

export function RunDebriefWait() {
	return (
		<div className="db" data-testid="run-debrief-wait">
			<div className="db-scene">
				<div aria-hidden="true" className="db-scene__map" />
				<div className="rn-paper db-head db-head--wait">
					<SkelLines
						height={22}
						label="Fetching the report"
						widths={PLATE_BARS}
					/>
				</div>
			</div>
		</div>
	);
}
