"use client";

// Season 0 page: a playable demo of parties and the group queue. Invite
// example friends into the six seats, pick the missions the squad is up for,
// keep only the ones it has not cleared, and queue. Example mercs only; the
// real party bar lives on the Play screen.

import { MVM_MISSIONS } from "@renown/game-data";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";

import { playSound } from "../sound";

type Seat = {
	classId: string;
	name: string;
	ready: boolean;
};

const YOU: Seat = { classId: "soldier", name: "You", ready: true };
const FRIENDS: readonly Seat[] = [
	{ classId: "heavy", name: "Example Heavy", ready: true },
	{ classId: "medic", name: "Example Medic", ready: false },
	{ classId: "engineer", name: "Example Engie", ready: true },
	{ classId: "scout", name: "Example Scout", ready: true },
	{ classId: "demoman", name: "Example Demo", ready: false },
];
const SEATS = 6;

// One mission from each of six maps, so the picker shows the spread.
const PICKS = (() => {
	const seen = new Set<string>();
	return MVM_MISSIONS.filter((mission) => {
		if (seen.has(mission.mapId) || mission.difficulty === "normal") {
			return false;
		}
		seen.add(mission.mapId);
		return true;
	}).slice(0, 6);
})();
// Two of them the example squad has cleared already.
const CLEARED = new Set(
	PICKS.filter((_, index) => index % 3 === 1).map((m) => m.id)
);

type Stage = "idle" | "searching" | "found" | "ready";
const STAGE_LINES: Readonly<Record<Stage, string>> = {
	found: "Server found near the squad. Waking it up.",
	idle: "",
	ready: "Ready. TF2 opens and drops the whole squad in.",
	searching: "Looking for a server for the squad.",
};

function sentenceCase(value: string): string {
	return value.charAt(0).toUpperCase() + value.slice(1);
}

export function SquadBoard() {
	const [invited, setInvited] = useState(2);
	const [picked, setPicked] = useState<ReadonlySet<string>>(
		() => new Set(PICKS.slice(0, 4).map((mission) => mission.id))
	);
	const [onlyNew, setOnlyNew] = useState(true);
	const [stage, setStage] = useState<Stage>("idle");

	const seats = [YOU, ...FRIENDS.slice(0, invited)];
	const queued = useMemo(
		() =>
			PICKS.filter(
				(mission) =>
					picked.has(mission.id) && !(onlyNew && CLEARED.has(mission.id))
			),
		[onlyNew, picked]
	);

	// The queue walks through its stages by itself, as the real one does.
	useEffect(() => {
		if (stage === "idle" || stage === "ready") {
			return;
		}
		const next: Stage = stage === "searching" ? "found" : "ready";
		const timer = window.setTimeout(() => {
			setStage(next);
			playSound(next === "ready" ? "join" : "notify");
		}, 1400);
		return () => window.clearTimeout(timer);
	}, [stage]);

	function invite() {
		if (invited < FRIENDS.length) {
			setInvited(invited + 1);
			playSound("expand");
			setStage("idle");
		}
	}

	function toggle(id: string) {
		const next = new Set(picked);
		if (next.has(id)) {
			next.delete(id);
		} else {
			next.add(id);
		}
		setPicked(next);
		setStage("idle");
	}

	const unready = seats.filter((seat) => !seat.ready).length;

	return (
		<div className="s0-squad" data-stage={stage}>
			<div className="s0-squad__seats">
				<p className="s0-squad__label">
					Your party · {seats.length} of {SEATS}
				</p>
				<ol>
					{Array.from({ length: SEATS }, (_, index) => {
						const seat = seats[index];
						if (!seat) {
							return (
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed seats
								<li className="s0-seat is-open" key={index}>
									{index === seats.length ? (
										<button onClick={invite} type="button">
											<span aria-hidden="true">+</span>
											Invite a friend
										</button>
									) : (
										<span className="s0-seat__empty">Open seat</span>
									)}
								</li>
							);
						}
						return (
							<li
								className="s0-seat"
								data-ready={seat.ready}
								data-you={seat === YOU}
								key={seat.name}
							>
								<Image
									alt=""
									height={52}
									src={`/assets/tf2/class-${seat.classId}.png`}
									unoptimized
									width={52}
								/>
								<b>{seat.name}</b>
								<small>
									{sentenceCase(seat.classId)} ·{" "}
									{seat.ready ? "Ready" : "Picking a class"}
								</small>
								<i aria-hidden="true" className="s0-seat__light" />
							</li>
						);
					})}
				</ol>
				<p className="s0-squad__hint">
					Invites go to your Steam friends who play Renown, or by a link.
				</p>
			</div>

			<div className="s0-squad__picker">
				<p className="s0-squad__label">The squad is up for</p>
				<ul>
					{PICKS.map((mission) => {
						const cleared = CLEARED.has(mission.id);
						const on = picked.has(mission.id);
						return (
							<li key={mission.id}>
								<button
									aria-pressed={on}
									className="s0-pick"
									data-cleared={cleared}
									data-skipped={on && onlyNew && cleared}
									onClick={() => toggle(mission.id)}
									type="button"
								>
									<b>{mission.name}</b>
									<small>
										{sentenceCase(mission.difficulty)} · {mission.waves} waves
										{cleared ? " · Cleared" : ""}
									</small>
								</button>
							</li>
						);
					})}
				</ul>
				<label className="s0-squad__toggle">
					<input
						checked={onlyNew}
						onChange={(event) => {
							setOnlyNew(event.target.checked);
							setStage("idle");
						}}
						type="checkbox"
					/>
					Only missions nobody in the squad has cleared
				</label>
				<div className="s0-squad__go">
					<button
						className="s0-btn s0-btn--go"
						disabled={queued.length === 0 || stage !== "idle"}
						onClick={() => {
							setStage("searching");
							playSound("queue");
						}}
						type="button"
					>
						Queue as a squad
					</button>
					<p aria-live="polite">
						{stage === "idle"
							? `Queues ${queued.length} mission${queued.length === 1 ? "" : "s"}. Any one of them can come up.${unready ? ` ${unready} still picking a class.` : ""}`
							: STAGE_LINES[stage]}
					</p>
				</div>
			</div>
		</div>
	);
}
