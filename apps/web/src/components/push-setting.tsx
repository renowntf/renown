"use client";

// Browser notifications (/account): on or off for this browser, and one
// switch per kind of news, which holds in every browser the merc turned on.
// The browser asks for permission only after "Turn on". Without the server's
// keys, and in the game's own window, there is nothing here.

import {
	PUSH_CATEGORIES,
	type PushAnswer,
	type PushCategory,
} from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
	readPush,
	savePushSwitch,
	syncPush,
	thisPushPlace,
	turnOffPush,
	turnOnPush,
} from "@/lib/push/push-client";
import type { PushPlace } from "@/lib/push/push-rules";
import { switchSaver } from "@/lib/switch-save";

const CATEGORIES: Record<PushCategory, { label: string; what: string }> = {
	announcements: {
		label: "Announcements",
		what: "News from the team and answers to your tickets",
	},
	community: {
		label: "Community",
		what: "Chat mentions, surges, community contracts and recruits",
	},
	items: { label: "Items", what: "New items and badges" },
	party: {
		label: "Party",
		what: "A ready match, invites and changes in your party",
	},
	progress: {
		label: "Progress",
		what: "Levels, achievements, contracts and honours",
	},
};

const FAILED = "That did not work. Please try again.";

type Loaded = "failed" | "off" | PushAnswer;

export function PushSetting({ userId }: { userId: string }) {
	const [place, setPlace] = useState<PushPlace>("hidden");
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [on, setOn] = useState(false);
	const [blocked, setBlocked] = useState(false);
	const [busy, setBusy] = useState(false);
	const [saving, setSaving] = useState<ReadonlySet<PushCategory>>(new Set());
	const [saveSwitch] = useState(() => switchSaver<PushCategory>(setSaving));

	const load = useCallback(async () => {
		const here = thisPushPlace();
		if (here === "hidden") {
			return;
		}
		const [answer, active] = await Promise.all([
			readPush(),
			here === "ready" ? syncPush(userId) : false,
		]);
		setPlace(here);
		setOn(active);
		setBlocked(here === "ready" && Notification.permission === "denied");
		setLoaded(answer ?? "failed");
	}, [userId]);

	useEffect(() => {
		void load();
	}, [load]);

	if (place === "hidden" || loaded === null || loaded === "off") {
		return null;
	}

	async function turnOn(publicKey: string) {
		setBusy(true);
		const result = await turnOnPush(userId, publicKey);
		setBusy(false);
		setOn(result === "on");
		setBlocked(result === "blocked");
		if (result === "failed") {
			toast.error(FAILED);
		}
	}

	async function turnOff() {
		setBusy(true);
		const done = await turnOffPush();
		setBusy(false);
		setOn(!done);
		if (!done) {
			toast.error(FAILED);
		}
	}

	async function flip(category: PushCategory, next: boolean) {
		const show = (value: boolean) =>
			setLoaded((current) =>
				current !== null && typeof current === "object"
					? {
							...current,
							settings: { ...current.settings, [category]: value },
						}
					: current
			);
		const saved = await saveSwitch(category, {
			next,
			read: async () => {
				const answer = await readPush();
				return answer && answer !== "off" ? answer.settings[category] : null;
			},
			save: (value) => savePushSwitch(category, value),
			show,
		});
		if (!saved) {
			toast.error(FAILED);
		}
	}

	return (
		<section
			aria-labelledby="notifications"
			className="rn-push"
			data-testid="push-setting"
		>
			<h2 id="notifications">Notifications</h2>
			<PushBody
				blocked={blocked}
				busy={busy}
				loaded={loaded}
				on={on}
				onFlip={flip}
				onRetry={load}
				onTurnOff={turnOff}
				onTurnOn={turnOn}
				place={place}
				saving={saving}
			/>
		</section>
	);
}

export function PushBody({
	blocked,
	busy,
	loaded,
	on,
	onFlip,
	onRetry,
	onTurnOff,
	onTurnOn,
	place,
	saving,
}: {
	blocked: boolean;
	busy: boolean;
	loaded: "failed" | PushAnswer;
	on: boolean;
	onFlip: (category: PushCategory, next: boolean) => void;
	onRetry: () => void;
	onTurnOff: () => void;
	onTurnOn: (publicKey: string) => void;
	place: PushPlace;
	/** The switches being saved: they take no press, and keep the focus. */
	saving: ReadonlySet<PushCategory>;
}) {
	if (place === "home-screen") {
		return (
			<p>
				On an iPhone or iPad, open Renown from your home screen first. Tap
				Share, then Add to Home Screen, open Renown from there and come back to
				this page.
			</p>
		);
	}
	if (place === "unsupported") {
		return <p>This browser cannot show notifications.</p>;
	}
	if (loaded === "failed") {
		return (
			<>
				<p>Your notification settings did not load.</p>
				<button className="rn-btn" onClick={onRetry} type="button">
					Try again
				</button>
			</>
		);
	}
	if (blocked) {
		return (
			<p role="status">
				Notifications are blocked for this site. Allow them in your browser
				settings, then reload this page.
			</p>
		);
	}
	if (!on) {
		return (
			<>
				<p>
					Get a notification when your match is ready, a party invites you or
					you receive an item, also while Renown is closed.
				</p>
				<button
					className="rn-btn rn-btn--go"
					disabled={busy}
					onClick={() => onTurnOn(loaded.publicKey)}
					type="button"
				>
					Turn on in this browser
				</button>
			</>
		);
	}
	return (
		<>
			<ul className="rn-account__methods">
				{PUSH_CATEGORIES.map((category) => {
					const { label, what } = CATEGORIES[category];
					const checked = loaded.settings[category];
					return (
						<li key={category}>
							<label className="rn-push__switch">
								<span className="rn-push__words">
									<strong>{label}</strong>
									<span>{what}</span>
								</span>
								<input
									aria-busy={saving.has(category) || undefined}
									aria-checked={checked}
									aria-disabled={saving.has(category) || undefined}
									checked={checked}
									onChange={(event) =>
										onFlip(category, event.currentTarget.checked)
									}
									role="switch"
									type="checkbox"
								/>
								<span aria-hidden className="rn-push__track" />
							</label>
						</li>
					);
				})}
			</ul>
			<p className="rn-account__hint">
				These hold in every browser where you turned notifications on.
			</p>
			<button
				className="rn-btn"
				disabled={busy}
				onClick={onTurnOff}
				type="button"
			>
				Turn off in this browser
			</button>
		</>
	);
}
