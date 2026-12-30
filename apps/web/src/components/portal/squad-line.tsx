// A squad written out on a record board: "Ana, You, Bo". Each name keeps its
// comma and stays on one line, so a phone breaks between names, never in one
// (styles/timer/shared.css).

import { Fragment } from "react";

export function SquadLine({
	className,
	mySteamId,
	squad,
}: {
	className: string;
	mySteamId: string | null;
	squad: readonly { displayName: string; steamId: string }[];
}) {
	return (
		<span className={className}>
			{squad.map((merc, index) => (
				<Fragment key={merc.steamId}>
					{index > 0 ? " " : null}
					<span className="rc-squadname">
						{merc.steamId === mySteamId ? <b>You</b> : merc.displayName}
						{index < squad.length - 1 ? "," : null}
					</span>
				</Fragment>
			))}
		</span>
	);
}
