"use client";

// /private: where a Renown Pass holder opens a private server and picks who
// may join it, and where the mercs they picked find it. The API decides who
// sees what (apps/server/src/routes/private-server.ts).

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { keepReturnPath } from "@/lib/return-path";
import { useAccountTimeZone } from "@/lib/time-zone/account";
import { useTimeZone } from "@/lib/time-zone/store";
import { useSession } from "@/lib/use-session";

import { SteamGate } from "../link-steam-panel";
import { copyText } from "../party-link-store";
import { LaunchScreen } from "../shell/launch-screen";
import { SkelLines } from "../skeleton-bars";
import SteamSignInButton from "../steam-sign-in-button";
import { AddMercsSheet } from "./add-mercs-sheet";
import type { PrivateServerChange } from "./private-server-api";
import { PrivateServerBody } from "./private-server-view";
import { takesMercs } from "./private-server-words";
import { usePrivateServer } from "./use-private-server";

import "../../styles/party.css";
import "../../styles/private-server.css";

const PAGE = "/private";

function Sheet({ children }: Readonly<{ children: ReactNode }>) {
	return (
		<section
			aria-labelledby="private-server-title"
			className="rn-paper rn-form rn-form--wide"
			data-testid="private-server"
		>
			<p className="rn-eyebrow">Mann Co. server room</p>
			<h1 id="private-server-title">Private server</h1>
			{children}
			<Link className="rn-textlink" href="/">
				Back to Play
			</Link>
		</section>
	);
}

function Wait() {
	return (
		<SkelLines height={40} label="Loading" widths={["100%", "72%", "100%"]} />
	);
}

export function PrivateServerSignIn() {
	return (
		// Either way to sign in comes back here (lib/return-path.ts).
		// biome-ignore lint/a11y/noStaticElementInteractions: it only notes the page
		<div className="rn-private" onClickCapture={keepReturnPath}>
			<p>Sign in to see the private servers you may join.</p>
			<SteamSignInButton label="Sign in with Steam" />
			<Link className="rn-textlink" href="/login">
				Sign in with an email
			</Link>
		</div>
	);
}

function Desk() {
	const desk = usePrivateServer();
	const zone = useTimeZone();
	const [adding, setAdding] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);
	const { answer, busy, feature, note, problem } = desk;
	const act = async (change: PrivateServerChange) => {
		setRefusal(null);
		setRefusal(await desk.change(change));
	};
	const copy = async () => {
		if (await copyText(new URL(PAGE, window.location.origin).toString())) {
			toast.success("Link copied. It opens for the mercs on your list.");
		} else {
			toast.error("This browser did not let Renown copy the link.");
		}
	};
	const server = answer?.server ?? null;
	// A window for a server that is gone stays closed when the next one opens.
	if (adding && answer && !takesMercs(server)) {
		setAdding(false);
	}
	return (
		<>
			<Sheet>
				<SteamGate feature={feature}>
					{refusal ? (
						<p className="rn-field__error rn-private__error" role="alert">
							{refusal}
						</p>
					) : null}
					{note ? <p role="status">{note}</p> : null}
					{answer ? (
						<PrivateServerBody
							actions={{
								busy,
								onAdd: () => setAdding(true),
								onClose: () => void act({ path: "/close" }),
								onCopy: () => void copy(),
								onOpen: () => void act({ path: "/open" }),
								onRemove: (steamId) =>
									void act({ body: { remove: [steamId] }, path: "/list" }),
							}}
							answer={answer}
							zone={zone}
						/>
					) : null}
					{!answer && problem ? (
						<>
							<p className="rn-field__error rn-private__error" role="alert">
								{problem}
							</p>
							<button className="rn-btn" onClick={desk.reload} type="button">
								Try again
							</button>
						</>
					) : null}
					{answer || problem ? null : <Wait />}
				</SteamGate>
			</Sheet>
			<LaunchScreen />
			{adding && takesMercs(server) ? (
				<AddMercsSheet
					busy={busy}
					listed={new Set(server.allow.map((person) => person.steamId))}
					onAdd={(add) => desk.change({ body: { add }, path: "/list" })}
					onClose={() => setAdding(false)}
				/>
			) : null}
		</>
	);
}

export function PrivateServerScreen() {
	const session = useSession();
	useAccountTimeZone(session);
	if (session.isPending) {
		return (
			<Sheet>
				<Wait />
			</Sheet>
		);
	}
	return session.data?.user ? (
		<Desk key={session.data.user.id} />
	) : (
		<Sheet>
			<PrivateServerSignIn />
		</Sheet>
	);
}
