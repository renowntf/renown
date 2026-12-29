"use client";

// The parts of the apply page: a role's needs ticked off, the sentence that
// says where the merc stands, and what they sent before with staff's answer.

import {
	APPLICATION_ROLE_INFO,
	type Application,
	type ApplicationCheck,
	type ApplicationState,
	type ApplicationStatus,
	applicationCheckWords,
} from "@renown/game-data";

import { zoneDay } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";

const MARK_MET = "M3 9.5 7.2 14 15 4.5";
const MARK_OPEN = "M4.5 4.5l9 9m0-9-9 9";

/** One line a need: a tick or a cross, what is asked, how the merc stands. */
export function NeedsList({
	checks,
}: Readonly<{ checks: readonly ApplicationCheck[] }>) {
	return (
		<ul className="ap-needs" data-testid="apply-needs">
			{checks.map((check) => {
				const words = applicationCheckWords(check);
				const part = Math.min(1, check.have / check.need);
				return (
					<li data-met={check.met} key={check.key}>
						<svg
							aria-label={check.met ? "Done" : "Not yet"}
							className="ap-needs__mark"
							role="img"
							viewBox="0 0 18 18"
						>
							<path d={check.met ? MARK_MET : MARK_OPEN} />
						</svg>
						<div>
							<strong>{words.label}</strong>
							<span>{words.stand}</span>
							{check.met ? null : (
								<span aria-hidden="true" className="ap-needs__bar">
									<i style={{ width: `${part * 100}%` }} />
								</span>
							)}
						</div>
					</li>
				);
			})}
		</ul>
	);
}

/** Why there is no form right now; nothing when the merc may apply. */
export function StateNote({ state }: Readonly<{ state: ApplicationState }>) {
	const zone = useTimeZone();
	const words = {
		closed: "This role takes no applications right now.",
		needs: "You can apply once every line has a tick.",
		pending: "Your application waits for an answer. You can have one at a time.",
		ready: null,
		waiting:
			state.kind === "waiting"
				? `You can apply for this role again on ${zoneDay(state.until, zone)}.`
				: null,
	}[state.kind];
	return words ? (
		<p className="ap-note" data-testid="apply-state">
			{words}
		</p>
	) : null;
}

const STATUS_LABEL: Readonly<Record<ApplicationStatus, string>> = {
	accepted: "Accepted",
	declined: "Declined",
	open: "Waits for staff",
};

/** What the merc sent, newest first, each with staff's answer. */
export function OwnApplications({
	applications,
}: Readonly<{ applications: readonly Application[] }>) {
	const zone = useTimeZone();
	if (applications.length === 0) {
		return null;
	}
	return (
		<section aria-labelledby="ap-own" className="ap-own">
			<h2 id="ap-own">Your applications</h2>
			<ul data-testid="apply-own">
				{applications.map((entry) => (
					<li data-status={entry.status} key={entry.id}>
						<p className="ap-own__head">
							<strong>{APPLICATION_ROLE_INFO[entry.role].label}</strong>
							<span className="rn-tag ap-own__status">
								{STATUS_LABEL[entry.status]}
							</span>
						</p>
						<p>
							Sent {zoneDay(entry.sentAt, zone)}
							{entry.answeredAt
								? `, answered ${zoneDay(entry.answeredAt, zone)}`
								: null}
						</p>
						{entry.reason ? (
							<p className="ap-own__reason">
								<b>Staff wrote:</b> {entry.reason}
							</p>
						) : null}
						{entry.status === "accepted" && entry.role === "mod" ? (
							<p>The staff pages open once an admin adds you to the team.</p>
						) : null}
						<details>
							<summary>What you wrote</summary>
							<p className="ap-own__text">{entry.text}</p>
							{entry.work ? (
								<a
									href={entry.work}
									rel="noopener noreferrer nofollow"
									target="_blank"
								>
									{entry.work}
								</a>
							) : null}
						</details>
					</li>
				))}
			</ul>
		</section>
	);
}
