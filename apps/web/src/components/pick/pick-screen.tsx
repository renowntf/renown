"use client";

// The upgrade pick in the in-game MOTD window. Each merc gets their own page,
// signed in by the MOTD ticket, with their own offers: three run-only
// upgrades drawn as TF2 item cards. Click one, or press 1, 2 or 3. The game
// server applies it and closes the window. Below: what the merc already holds
// for this run, and who in the squad has locked in.

import { env } from "@renown/env/web";
import type {
	RunPick,
	RunPickOffer,
	RunPickQuality,
	RunPickSquadMerc,
} from "@renown/game-data";
import { parseRunPick, RUN_PICK_QUALITY_NAME } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

import { LinkSteamPanel } from "../link-steam-panel";
import { CLASS_ICON_URLS } from "../portal/shared";

import "../../styles/pick.css";
import "../../styles/pick-strip.css";

const POLL_MS = 2000;

function apiUrl(): string {
	return new URL(
		"/api/renown/pick",
		env.NEXT_PUBLIC_SERVER_URL ?? window.location.origin
	).toString();
}

function iconUrl(icon: string): string {
	return `/assets/renown/upgrades/${icon}.webp`;
}

type Load =
	| { kind: "loading" }
	| { kind: "none"; message: string }
	| { feature: SteamFeature; kind: "steam" }
	| { kind: "open"; pick: RunPick };

/**
 * The heading with no pick on screen. Without Steam the site cannot read the
 * picks, so it never says there is nothing to pick: the panel says why.
 */
function emptyTitle(load: Load): string {
	switch (load.kind) {
		case "loading":
			return "Opening the crate";
		case "steam":
			return "Perk picks";
		default:
			return "Nothing to pick";
	}
}

function useSecondsLeft(expiresAt: string | null): number | null {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!expiresAt) {
			return;
		}
		const timer = window.setInterval(() => setNow(Date.now()), 250);
		return () => window.clearInterval(timer);
	}, [expiresAt]);
	if (!expiresAt) {
		return null;
	}
	const end = Date.parse(expiresAt);
	return Number.isFinite(end)
		? Math.max(0, Math.ceil((end - now) / 1000))
		: null;
}

export function PickScreen() {
	const [load, setLoad] = useState<Load>({ kind: "loading" });
	const [sending, setSending] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const total = useRef<number | null>(null);

	const fetchPick = useCallback(async (signal?: AbortSignal) => {
		const response = await fetch(apiUrl(), { credentials: "include", signal });
		if (response.status === 401) {
			setLoad({
				kind: "none",
				message: "This window opens from the game. Pick your perk there.",
			});
			return;
		}
		const feature = await steamRequiredIn(response);
		if (feature) {
			setLoad({ feature, kind: "steam" });
			return;
		}
		if (!response.ok) {
			setLoad({
				kind: "none",
				message: "No perk to pick right now. You can close this window.",
			});
			return;
		}
		const pick = parseRunPick(await response.json());
		if (!pick) {
			setLoad({
				kind: "none",
				message:
					"This pick could not be read. Close this window and the game shows your picks in its menu.",
			});
			return;
		}
		if (total.current === null) {
			total.current = Math.max(
				1,
				Math.round((Date.parse(pick.expiresAt) - Date.now()) / 1000)
			);
		}
		setLoad({ kind: "open", pick });
	}, []);

	// First load, then follow the squad until everyone has locked in.
	const pick = load.kind === "open" ? load.pick : null;
	const everyone = pick
		? pick.squad.every((merc) => merc.picked) && pick.chosen
		: false;
	useEffect(() => {
		const controller = new AbortController();
		if (load.kind === "loading") {
			fetchPick(controller.signal).catch(() => {
				if (!controller.signal.aborted) {
					setLoad({
						kind: "none",
						message:
							"Could not reach Renown. Close this window and the game shows your picks in its menu.",
					});
				}
			});
			return () => controller.abort();
		}
		if (load.kind !== "open" || everyone) {
			return () => controller.abort();
		}
		const timer = window.setInterval(() => {
			fetchPick(controller.signal).catch(() => undefined);
		}, POLL_MS);
		return () => {
			window.clearInterval(timer);
			controller.abort();
		};
	}, [everyone, fetchPick, load.kind]);

	const take = useCallback(
		async (offer: RunPickOffer) => {
			if (!pick || pick.chosen || sending) {
				return;
			}
			setSending(offer.id);
			setError(null);
			try {
				const response = await fetch(apiUrl(), {
					body: JSON.stringify({ offerId: offer.id, pickId: pick.pickId }),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				});
				const next = response.ok ? parseRunPick(await response.json()) : null;
				if (next) {
					setLoad({ kind: "open", pick: next });
				} else {
					setError(
						response.status === 409
							? "That pick has closed."
							: "That did not go through. Try again."
					);
					await fetchPick();
				}
			} catch {
				setError("That did not go through. Try again.");
			} finally {
				setSending(null);
			}
		},
		[fetchPick, pick, sending]
	);

	// 1, 2, 3 on the keyboard take the matching card.
	useEffect(() => {
		if (!pick || pick.chosen) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			const index = Number.parseInt(event.key, 10) - 1;
			const offer = pick.offers[index];
			if (offer) {
				event.preventDefault();
				void take(offer);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [pick, take]);

	const secondsLeft = useSecondsLeft(pick?.expiresAt ?? null);

	if (!pick) {
		return (
			<main className="rn-app pk pk--empty" data-testid="pick-motd">
				<section className="pk-empty">
					<p className="pk-kicker">
						<b className="pk-kicker__mode">Gauntlet</b> perk
					</p>
					<h1>{emptyTitle(load)}</h1>
					{load.kind === "none" ? <p>{load.message}</p> : null}
					{load.kind === "steam" ? (
						<LinkSteamPanel feature={load.feature} />
					) : null}
				</section>
			</main>
		);
	}

	const chosen = pick.offers.find((offer) => offer.id === pick.chosen) ?? null;
	const timeUp = !chosen && secondsLeft === 0;
	const share =
		secondsLeft !== null && total.current ? secondsLeft / total.current : 1;

	return (
		<main
			className={`rn-app pk${chosen ? " is-locked" : ""}`}
			data-testid="pick-motd"
		>
			<header className="pk-head">
				<div className="pk-head__words">
					<p className="pk-kicker">
						<b className="pk-kicker__mode">Wave {pick.wave} cleared</b> · Pick{" "}
						{pick.round}
						{pick.mission ? <span> · {pick.mission}</span> : null}
					</p>
					<h1>{chosen ? "Locked in" : timeUp ? "Time's up" : "Pick a perk"}</h1>
					<p className="pk-sub">
						{chosen
							? "Yours for the rest of the run. The game closes this window."
							: timeUp
								? "The server is picking for you."
								: "Yours for the rest of the run. Click one or press its number."}
					</p>
				</div>
				{chosen ? null : (
					<div
						aria-label={`${secondsLeft ?? 0} seconds left`}
						className={`pk-clock${secondsLeft !== null && secondsLeft <= 5 ? " is-low" : ""}`}
						role="timer"
						style={{ "--pk-left": share } as React.CSSProperties}
					>
						<b>{secondsLeft ?? ""}</b>
						<span>sec</span>
					</div>
				)}
			</header>

			<ol className="pk-cards">
				{pick.offers.map((offer, index) => (
					<li key={offer.id} style={{ "--pk-i": index } as React.CSSProperties}>
						<OfferCard
							chosen={chosen?.id === offer.id}
							disabled={Boolean(chosen) || timeUp || sending !== null}
							index={index}
							offer={offer}
							onTake={() => void take(offer)}
							other={Boolean(chosen) && chosen?.id !== offer.id}
							sending={sending === offer.id}
						/>
					</li>
				))}
			</ol>
			{error ? (
				<p className="pk-error" role="alert">
					{error}
				</p>
			) : null}

			<footer className="pk-foot">
				<section aria-label="Your run so far" className="pk-build">
					<h2>Your build</h2>
					{pick.build.length === 0 && !chosen ? (
						<p className="pk-build__none">Nothing yet. This is your first.</p>
					) : (
						<ul>
							{mergeBuild(pick, chosen).map((item) => (
								<li
									className={`pk-q-${item.quality}${item.fresh ? " is-fresh" : ""}`}
									key={item.id}
									title={item.name}
								>
									<img alt="" height={32} src={iconUrl(item.icon)} width={32} />
									<span>{item.name}</span>
									{item.stacks > 1 ? <b>×{item.stacks}</b> : null}
								</li>
							))}
						</ul>
					)}
				</section>
				<section aria-label="Squad" className="pk-squad">
					<h2>
						Squad
						<span>
							{pick.squad.filter((merc) => merc.picked).length} of{" "}
							{pick.squad.length} locked in
						</span>
					</h2>
					<ul>
						{pick.squad.map((merc) => (
							<SquadMerc key={merc.steamId} merc={merc} />
						))}
					</ul>
				</section>
			</footer>
		</main>
	);
}

/** The build with this pick added, so a locked-in merc sees it land. */
function mergeBuild(pick: RunPick, chosen: RunPickOffer | null) {
	const items = pick.build.map((item) => ({ ...item, fresh: false }));
	if (!chosen) {
		return items;
	}
	const held = items.find((item) => item.id === chosen.id);
	if (held) {
		held.stacks += 1;
		held.fresh = true;
		return items;
	}
	return [
		...items,
		{
			fresh: true,
			icon: chosen.icon,
			id: chosen.id,
			name: chosen.name,
			quality: chosen.quality,
			stacks: 1,
		},
	];
}

function OfferCard({
	chosen,
	disabled,
	index,
	offer,
	onTake,
	other,
	sending,
}: {
	chosen: boolean;
	disabled: boolean;
	index: number;
	offer: RunPickOffer;
	onTake: () => void;
	other: boolean;
	sending: boolean;
}) {
	const quality: RunPickQuality = offer.quality;
	return (
		<button
			aria-label={`${offer.name}, ${RUN_PICK_QUALITY_NAME[quality]}. ${offer.lines.map((line) => line.text).join(". ")}`}
			aria-pressed={chosen}
			className={`pk-card pk-q-${quality}${chosen ? " is-chosen" : ""}${other ? " is-other" : ""}${sending ? " is-sending" : ""}`}
			disabled={disabled && !chosen}
			onClick={onTake}
			type="button"
		>
			<span className="pk-card__well">
				<span aria-hidden="true" className="pk-card__quality">
					{RUN_PICK_QUALITY_NAME[quality]}
				</span>
				{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a kbd key cap is never focusable; it only shows the shortcut */}
				<kbd aria-hidden="true" className="rn-key pk-card__key">
					{index + 1}
				</kbd>
				{quality === "unusual" ? (
					<span aria-hidden="true" className="pk-card__embers">
						<i />
						<i />
						<i />
						<i />
						<i />
					</span>
				) : null}
				<img
					alt=""
					className="pk-card__icon"
					height={64}
					src={iconUrl(offer.icon)}
					width={64}
				/>
			</span>
			<span className="pk-card__text">
				<strong className="pk-card__name">{offer.name}</strong>
				<span className="pk-card__level">
					{offer.stacks > 0
						? `Level ${offer.stacks + 1} Perk · you have ${offer.stacks}`
						: "New Perk"}
				</span>
				<span className="pk-card__lines">
					{offer.lines.map((line) => (
						<span className={`pk-line pk-line--${line.kind}`} key={line.text}>
							{line.text}
						</span>
					))}
				</span>
			</span>
			<span aria-hidden="true" className="pk-card__take">
				{chosen ? "Taken" : sending ? "Taking" : "Take it"}
			</span>
			{chosen ? (
				<span aria-hidden="true" className="pk-card__stamp">
					Taken
				</span>
			) : null}
		</button>
	);
}

function SquadMerc({ merc }: { merc: RunPickSquadMerc }) {
	return (
		<li
			className={`pk-merc${merc.self ? " is-self" : ""}${merc.picked ? " is-in" : ""}`}
		>
			{CLASS_ICON_URLS[merc.classId] ? (
				<img
					alt=""
					className="pk-merc__class"
					height={28}
					src={CLASS_ICON_URLS[merc.classId]}
					width={28}
				/>
			) : null}
			<span className="pk-merc__name">{merc.self ? "You" : merc.name}</span>
			{merc.picked ? (
				<span className={`pk-merc__pick pk-q-${merc.picked.quality}`}>
					<img alt="" height={22} src={iconUrl(merc.picked.icon)} width={22} />
					{merc.picked.name}
				</span>
			) : (
				<span className="pk-merc__wait">Picking</span>
			)}
		</li>
	);
}
