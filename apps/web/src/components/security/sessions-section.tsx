"use client";

import { useTimeZone } from "@/lib/time-zone/store";
import { formatWhen } from "./format";
import { ActionError, ConfirmButton, SecuritySection } from "./security-parts";
import type { SessionRow, SessionsProps } from "./types";
import { useAction } from "./use-action";

function SessionItem({
	onRevoke,
	session,
}: {
	onRevoke: SessionsProps["onRevoke"];
	session: SessionRow;
}) {
	const zone = useTimeZone();
	const { error, pending, run } = useAction();
	return (
		<li className={session.current ? "rn-sec__row is-current" : "rn-sec__row"}>
			<div className="rn-sec__grow">
				<b>
					{session.device}
					{session.current ? (
						<span className="rn-tag rn-tag--red">This device</span>
					) : null}
				</b>
				<small>
					{session.place ? `${session.place}. ` : ""}
					Last active {formatWhen(session.lastActiveAt, zone)}
				</small>
				<ActionError message={error} />
			</div>
			{session.current ? null : (
				<button
					className="rn-btn rn-btn--sm"
					disabled={pending}
					onClick={() => run(() => onRevoke(session.id))}
					type="button"
				>
					{pending ? "Signing out" : "Sign out"}
				</button>
			)}
		</li>
	);
}

/** Every signed-in browser and device, with sign out. */
export function SessionsSection(props: SessionsProps) {
	const { error, pending, run } = useAction();
	const others = props.sessions.filter((session) => !session.current).length;
	return (
		<SecuritySection
			id="devices"
			lead="Every browser and device signed in to your account. Do not know one? Sign it out and change your password."
			status={{ label: `${props.sessions.length} signed in`, on: true }}
			title="Signed-in devices"
		>
			<ul className="rn-sec__list">
				{props.sessions.map((session) => (
					<SessionItem
						key={session.id}
						onRevoke={props.onRevoke}
						session={session}
					/>
				))}
			</ul>
			<ActionError message={error} />
			<div className="rn-sec__actions">
				<ConfirmButton
					confirmLabel={`Sign out ${others === 1 ? "1 device" : `${others} devices`}`}
					disabled={pending || others === 0}
					onConfirm={() => run(props.onRevokeOthers)}
				>
					Sign out all other devices
				</ConfirmButton>
			</div>
		</SecuritySection>
	);
}
