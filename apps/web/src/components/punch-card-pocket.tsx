"use client";

// The pocket under the daily duty punch card: what the streak paid that the
// merc spends by hand. A Squad Banner is planted here and flies on the
// merc's next mission (+10% XP for the whole squad); a Contract Reroll is
// spent on the Contracts board, so this links there. Data:
// punch-card-rewards.ts. Styles: styles/punch-card.css (.pc-pocket).

import {
	DUTY_BANNER_XP_PERCENT,
	DUTY_MAX_BANNERS,
	DUTY_MAX_REROLLS,
	DUTY_STREAK_REWARDS,
} from "@renown/game-data";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useState } from "react";
import { toast } from "sonner";

import { keepReturnPath } from "@/lib/return-path";
import { useSession } from "@/lib/use-session";

import { LinkSteamPanel } from "./link-steam-panel";
import { goTo } from "./portal/store-nav";
import { useStreakPocket } from "./punch-card-rewards";
import { playSound } from "./sound";

type BannerState = "empty" | "flown" | "planted" | "ready";

const BANNER_DAY =
	DUTY_STREAK_REWARDS.find((entry) => entry.kind === "banner")?.day ?? 14;
const REROLL_DAY =
	DUTY_STREAK_REWARDS.find((entry) => entry.kind === "reroll")?.day ?? 5;

/** The Squad Banner on its pole: Soldier's banner, in team RED, with the
 *  card's star struck in gold. Furled and dashed when the pocket is empty. */
function BannerArt({ state }: { state: BannerState }) {
	return (
		<svg
			aria-hidden="true"
			className="pc-pocket__flag"
			data-state={state}
			viewBox="0 0 64 100"
		>
			<rect
				className="pc-pocket__pole"
				height="94"
				rx="1.5"
				width="4"
				x="8"
				y="4"
			/>
			<rect
				className="pc-pocket__pole"
				height="3.5"
				rx="1.5"
				width="50"
				x="6"
				y="8"
			/>
			<circle className="pc-pocket__finial" cx="10" cy="4" r="3.2" />
			<g className="pc-pocket__cloth">
				<path d="M13 12h41v52l-20.5-10L13 64z" />
				<path className="pc-pocket__trim" d="M13 12h41v6H13z" />
				<path
					className="pc-pocket__star"
					d="M33.5 26l2.9 6 6.6.9-4.8 4.6 1.2 6.6-5.9-3.2-5.9 3.2 1.2-6.6-4.8-4.6 6.6-.9z"
				/>
			</g>
			<path className="pc-pocket__ground" d="M0 98h30" />
		</svg>
	);
}

function bannerLine(state: BannerState, banners: number): string {
	switch (state) {
		case "planted":
			return `Up for your next mission on any Renown server. Everybody in it earns +${DUTY_BANNER_XP_PERCENT}% XP.`;
		case "flown":
			return banners > 0
				? `It flew on your last mission: +${DUTY_BANNER_XP_PERCENT}% XP for the squad. Plant the next one any time.`
				: `It flew on your last mission: +${DUTY_BANNER_XP_PERCENT}% XP for the squad.`;
		case "ready":
			return `Plant it now and everybody in your next mission earns +${DUTY_BANNER_XP_PERCENT}% XP.`;
		default:
			return `None held. Day ${BANNER_DAY} of every card pays one.`;
	}
}

function SquadBanner({
	banners,
	flown,
	onPlant,
	planted,
	planting,
}: {
	banners: number;
	flown: boolean;
	onPlant: () => Promise<boolean>;
	planted: boolean;
	planting: boolean;
}) {
	const lineId = useId();
	// The stamp slams down only when planted in this visit.
	const [fresh, setFresh] = useState(false);
	useEffect(() => {
		if (!fresh) {
			return;
		}
		const timer = window.setTimeout(() => setFresh(false), 1200);
		return () => window.clearTimeout(timer);
	}, [fresh]);

	let state: BannerState = banners > 0 ? "ready" : "empty";
	if (planted) {
		state = "planted";
	} else if (flown) {
		state = "flown";
	}
	const spare = planted ? banners : Math.max(0, banners - 1);

	return (
		<section
			aria-label="Squad Banner"
			className="pc-pocket__item pc-pocket__item--banner"
			data-fresh={fresh ? "" : undefined}
			data-state={state}
		>
			<BannerArt state={state} />
			<div className="pc-pocket__body">
				<p className="pc-pocket__label">Streak reward</p>
				<h4 className="pc-pocket__name">Squad Banner</h4>
				<p
					aria-label={`${banners} of ${DUTY_MAX_BANNERS} Squad Banners held`}
					className="pc-pocket__held pc-pocket__held--banner"
					role="img"
				>
					{Array.from({ length: DUTY_MAX_BANNERS }, (_, index) => (
						<i
							aria-hidden="true"
							data-held={index < banners}
							// biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
							key={index}
						/>
					))}
					<span aria-hidden="true">
						{banners} of {DUTY_MAX_BANNERS} held
					</span>
				</p>
				<p className="pc-pocket__line" id={lineId}>
					{bannerLine(state, banners)}
				</p>
				{planted && spare > 0 ? (
					<p className="pc-pocket__note">
						One flies at a time. {spare} more in your pocket.
					</p>
				) : null}
			</div>
			<div className="pc-pocket__act">
				{state === "planted" ? (
					<span className="pc-pocket__stamp">Planted</span>
				) : null}
				{state === "flown" ? (
					<span className="pc-pocket__stamp pc-pocket__stamp--flown">
						Flown
					</span>
				) : null}
				{planted ? null : (
					<button
						aria-busy={planting}
						aria-describedby={lineId}
						className="pc-pocket__go"
						data-sound="none"
						disabled={banners <= 0 || planting}
						onClick={() => {
							onPlant()
								.then((ok) => setFresh(ok))
								.catch(() => undefined);
						}}
						type="button"
					>
						{planting ? "Planting" : "Plant"}
						<small>+{DUTY_BANNER_XP_PERCENT}% squad XP</small>
					</button>
				)}
			</div>
		</section>
	);
}

function ContractRerolls({ rerolls }: { rerolls: number }) {
	return (
		<section
			aria-label="Contract Rerolls"
			className="pc-pocket__item pc-pocket__item--reroll"
			data-state={rerolls > 0 ? "ready" : "empty"}
		>
			<div className="pc-pocket__body">
				<p className="pc-pocket__label">Streak reward</p>
				<h4 className="pc-pocket__name">Contract Reroll</h4>
				<p
					aria-label={`${rerolls} of ${DUTY_MAX_REROLLS} Contract Rerolls held`}
					className="pc-pocket__held pc-pocket__held--reroll"
					role="img"
				>
					{Array.from({ length: DUTY_MAX_REROLLS }, (_, index) => (
						<i
							aria-hidden="true"
							data-held={index < rerolls}
							// biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
							key={index}
						/>
					))}
					<span aria-hidden="true">
						{rerolls} of {DUTY_MAX_REROLLS} held
					</span>
				</p>
				<p className="pc-pocket__line">
					{rerolls > 0
						? "Swap a daily order or a weekly operation you do not fancy. A daily order takes your free reroll first."
						: `None held. Day ${REROLL_DAY} of every card pays one.`}
				</p>
			</div>
			<div className="pc-pocket__act">
				<Link
					className="pc-pocket__link"
					data-sound="item-paper"
					href="/contracts#daily-orders"
					onClick={(event) => {
						// On Contracts already: scroll to the orders, or open the
						// Drawer tab when another Contracts tab is up.
						const orders = document.getElementById("daily-orders");
						if (orders) {
							event.preventDefault();
							window.history.replaceState(null, "", "#daily-orders");
							orders.scrollIntoView({ behavior: "smooth", block: "start" });
						} else if (window.location.pathname === "/contracts") {
							event.preventDefault();
							goTo("/contracts#daily-orders");
						}
					}}
				>
					To the orders
				</Link>
			</div>
		</section>
	);
}

/** Why the pocket cannot show, with a way forward. */
function PocketNote({
	children,
	onRetry,
}: {
	children: ReactNode;
	onRetry?: () => void;
}) {
	return (
		<div className="pc-pocket pc-pocket--note" role="status">
			<p>{children}</p>
			{onRetry ? (
				<button className="pc-pocket__retry" onClick={onRetry} type="button">
					Try again
				</button>
			) : null}
		</div>
	);
}

export function PunchCardPocket({
	streak,
	today,
}: {
	streak: number;
	today: boolean;
}) {
	const { data: session } = useSession();
	const { flownAt, plant, planting, pocket, refresh, status } = useStreakPocket(
		`${streak}:${today}`,
		session?.user.id ?? null
	);

	async function onPlant(): Promise<boolean> {
		const result = await plant();
		if (result.ok) {
			playSound("purchase-stamp");
			toast.success(
				`Squad Banner planted. Your whole squad earns +${DUTY_BANNER_XP_PERCENT}% XP on your next mission.`
			);
		} else {
			playSound("error");
			toast.error(result.reason);
		}
		return result.ok;
	}

	if (status === "signed-out") {
		return (
			<PocketNote>
				Your session ran out. {/* A full load forgets the old session. */}
				<a href="/login" onClick={keepReturnPath}>
					Sign in again
				</a>{" "}
				to plant a Squad Banner or spend a Contract Reroll.
			</PocketNote>
		);
	}
	if (status === "no-steam") {
		return <LinkSteamPanel feature="daily-duty" />;
	}
	if (!pocket) {
		if (status === "error" || status === "offline") {
			return (
				<PocketNote onRetry={refresh}>
					{status === "offline"
						? "No connection, so your Squad Banner and Contract Rerolls cannot show."
						: "Mann Co. could not find your pocket just now."}
				</PocketNote>
			);
		}
		// Still asking, or an API from before daily duty: nothing to show.
		return null;
	}

	return (
		<section aria-label="Streak rewards to spend" className="pc-pocket">
			{pocket.banners === null ? null : (
				<SquadBanner
					banners={pocket.banners}
					flown={flownAt !== null}
					onPlant={onPlant}
					planted={pocket.bannerPlanted}
					planting={planting}
				/>
			)}
			<ContractRerolls rerolls={pocket.rerolls} />
		</section>
	);
}
