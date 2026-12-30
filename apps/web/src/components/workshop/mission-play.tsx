"use client";

// "Play it" on a shared mission's page (#360): the party's leader starts the
// mission on a Renown server, and its mercs see it load and join it. The API
// decides everything (apps/server/src/routes/player-mission-play.ts). The two
// questions open as a sheet, on a phone the bottom drawer (PartySheet).

import Link from "next/link";
import { type ReactNode, useState } from "react";

import { keepReturnPath } from "@/lib/return-path";
import { useSession } from "@/lib/use-session";

import { SteamGate } from "../link-steam-panel";
import { PartySheet, SheetHead } from "../portal/party-parts";
import { LaunchScreen } from "../shell/launch-screen";
import { SkelLines } from "../skeleton-bars";
import { MissionPlayBody } from "./mission-play-view";
import { partyWords, WORTH_NOTHING } from "./mission-play-words";
import { useMissionPlay } from "./use-mission-play";

import "../../styles/party.css";

function Paper({ children }: Readonly<{ children: ReactNode }>) {
	return (
		<section
			aria-labelledby="mission-play-title"
			className="rn-paper ws-paper ws-play"
			data-testid="mission-play"
		>
			<h2 id="mission-play-title">Play it</h2>
			{children}
		</section>
	);
}

/** Asks before a server is taken or given back. It stays open while the
 * answer is on its way, and with the reason when the API refuses. */
export function AskSheet({
	busy,
	children,
	go,
	onClose,
	onGo,
	stops = false,
	title,
}: Readonly<{
	busy: boolean;
	children: ReactNode;
	go: string;
	onClose: () => void;
	/** Answers what went wrong, or null. */
	onGo: () => Promise<string | null>;
	stops?: boolean;
	title: string;
}>) {
	const [refusal, setRefusal] = useState<string | null>(null);
	const send = async () => {
		setRefusal(null);
		const error = await onGo();
		if (error) {
			setRefusal(error);
		} else {
			onClose();
		}
	};
	return (
		<PartySheet
			busy={busy}
			className="ws-play-sheet"
			label={title}
			onClose={onClose}
		>
			<SheetHead label="Renown server" onClose={onClose}>
				{title}
			</SheetHead>
			{children}
			{refusal ? (
				<p className="ws-play__error" role="alert">
					{refusal}
				</p>
			) : null}
			<button
				className={`rn-btn ${stops ? "rn-btn--red" : "rn-btn--go"}`}
				data-testid="mission-go"
				disabled={busy}
				onClick={() => void send()}
				type="button"
			>
				{go}
			</button>
		</PartySheet>
	);
}

function Desk({ id, title }: Readonly<{ id: string; title: string }>) {
	const desk = useMissionPlay(id);
	const [asking, setAsking] = useState<"start" | "stop" | null>(null);
	const { answer, busy, feature, missing, problem } = desk;
	if (missing) {
		return null;
	}
	const close = () => setAsking(null);
	return (
		<>
			<Paper>
				<SteamGate feature={feature}>
					{answer ? (
						<MissionPlayBody
							actions={{
								busy,
								onStart: () => setAsking("start"),
								onStop: () => setAsking("stop"),
							}}
							answer={answer}
							id={id}
						/>
					) : null}
					{!answer && problem ? (
						<>
							<p className="ws-play__error" role="alert">
								{problem}
							</p>
							<div className="ws-actions">
								<button className="rn-btn" onClick={desk.reload} type="button">
									Try again
								</button>
							</div>
						</>
					) : null}
					{answer || problem ? null : (
						<SkelLines height={20} label="Loading" widths={["100%", "60%"]} />
					)}
				</SteamGate>
			</Paper>
			<LaunchScreen />
			{asking === "start" ? (
				<AskSheet
					busy={busy}
					go={busy ? "Starting" : "Start the mission"}
					onClose={close}
					onGo={() => desk.change("start")}
					title={title}
				>
					<p>
						Takes a server for {partyWords(answer?.party ?? 1)}. Nobody else can
						join it. It goes back to the other servers when the run is over, or
						when nobody has been on it for a few minutes.
					</p>
					<p>{WORTH_NOTHING}</p>
				</AskSheet>
			) : null}
			{asking === "stop" ? (
				<AskSheet
					busy={busy}
					go={busy ? "Stopping" : "Stop the mission"}
					onClose={close}
					onGo={() => desk.change("stop")}
					stops
					title="Stop the mission?"
				>
					<p>The run ends for everyone on the server.</p>
				</AskSheet>
			) : null}
		</>
	);
}

export function MissionPlaySignIn() {
	return (
		<Paper>
			<p>
				Sign in to play this mission with your party on a Renown server.{" "}
				{WORTH_NOTHING}
			</p>
			<div className="ws-actions">
				<Link
					className="rn-btn rn-btn--go"
					href="/login"
					onClick={keepReturnPath}
				>
					Sign in
				</Link>
			</div>
		</Paper>
	);
}

export function MissionPlay({ id, title }: { id: string; title: string }) {
	const session = useSession();
	if (session.isPending) {
		return (
			<Paper>
				<SkelLines height={20} label="Loading" widths={["100%", "60%"]} />
			</Paper>
		);
	}
	const user = session.data?.user;
	return user ? (
		<Desk id={id} key={user.id} title={title} />
	) : (
		<MissionPlaySignIn />
	);
}
