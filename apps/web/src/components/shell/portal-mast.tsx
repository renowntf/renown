"use client";

// The portal's top bar (shell.css): the logo back to Play, the tabs (links
// to each screen's address, so a crawler can follow them), the
// signed-in merc's purse, season pass and name chip, the offline note, the
// bell, and the Steam sign-in for a guest. While the session check runs it
// says "Checking Steam"; when the check fails (lib/patient-fetch.ts gives up)
// it says so, with Retry (session-check.tsx).

import {
	getSeasonLevelBadge,
	type PortalSnapshot,
	seasonalThemeById,
	seasonDisplayLabel,
} from "@renown/game-data";
import Image from "next/image";
import { authClient } from "@/lib/auth-client";
import { lookOf } from "../cosmetics/card-look";
import { useCosmeticCatalog } from "../cosmetics/catalog-store";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { paintColorOf } from "../cosmetics/types";
import { LevelBadge } from "../level-badge";
import { NotificationBell } from "../notifications/notification-bell";
import { formatSavedAt, type SavedPlayer } from "../offline";
import {
	DUCK_JOURNAL_IMAGE_URL,
	formatNumber,
	localBadgeAsset,
	SPELL_SHARD_IMAGE_URL,
} from "../portal/shared";
import SteamSignInButton from "../steam-sign-in-button";
import { PurseBars } from "./purse-bars";
import { RosetteMark } from "./rosette-mark";
import { SessionCheckFailed, sessionCheckFailed } from "./session-check";
import {
	MainTabs,
	type PortalTab,
	plainClick,
	type TabCounts,
} from "./shell-tabs";

interface PortalMastProps {
	authPending: boolean;
	/** When the data on screen came from the API, for the offline note. */
	dataAt: number | null;
	online: boolean;
	onOpenDuckPass: () => void;
	onOpenHome: () => void;
	onOpenTab: (tab: PortalTab) => void;
	/** The signed-in merc, or the one saved on this device while offline. */
	player: SavedPlayer | null;
	snapshot: PortalSnapshot;
	spellShards: number;
	tab: PortalTab;
	tabCounts: TabCounts;
}

/** Marks the masthead's Pass as the page while the Pass tab is open. */
function pageWhen(here: boolean): "page" | undefined {
	return here ? "page" : undefined;
}

/** The signed-in merc's paint colour, for their name on the chip. */
function useChipPaint(enabled: boolean): string | undefined {
	const cosmeticCatalog = useCosmeticCatalog();
	const { answer: myCosmetics } = useMyCosmetics(enabled);
	return myCosmetics.status === "ready" && cosmeticCatalog.status === "ready"
		? paintColorOf(
				lookOf(
					{ displayName: "" },
					myCosmetics.data.equipped,
					cosmeticCatalog.data
				)
			)
		: undefined;
}

/** The season plate on the logo. Of "Season 1 · Smissmas" a narrow phone
 *  keeps the name alone (shell/responsive.css hides the lead). */
function SeasonPlate({ label }: { label: string }) {
	const cut = label.indexOf(" · ");
	if (cut <= 0) {
		return <span className="rn-logo__kicker">{label}</span>;
	}
	return (
		<span className="rn-logo__kicker">
			<span className="rn-logo__kicker-lead">{label.slice(0, cut + 3)}</span>
			{label.slice(cut + 3)}
		</span>
	);
}

export function PortalMast({
	authPending,
	dataAt,
	online,
	onOpenDuckPass,
	onOpenHome,
	onOpenTab,
	player,
	snapshot,
	spellShards,
	tab,
	tabCounts,
}: PortalMastProps) {
	const isAuthenticated = player !== null;
	const progress = snapshot.progression;
	const seasonBadge = getSeasonLevelBadge(progress.seasonLevel);
	// Your cosmetics: the chip shows your name in its paint. Online, the merc
	// on the chip is the signed-in one (offline it is the saved one).
	const chipPaint = useChipPaint(isAuthenticated && online);
	// The same session atom the portal reads authPending from.
	const session = authClient.useSession();
	const checkFailed = online && !authPending && sessionCheckFailed(session);
	return (
		<header className="rn-mast">
			<a
				aria-label="Renown, back to Play"
				className="rn-logo"
				href="/"
				onClick={(event) => {
					if (plainClick(event)) {
						event.preventDefault();
						onOpenHome();
					}
				}}
			>
				<RosetteMark className="rn-logo__mark" outlined />
				<SeasonPlate
					label={seasonDisplayLabel(
						snapshot.season,
						seasonalThemeById(snapshot.seasonalTheme?.id)
					)}
				/>
				<span className="rn-logo__word">
					Renown<b>.tf</b>
				</span>
			</a>

			<MainTabs onOpen={onOpenTab} tab={tab} {...tabCounts} />

			{isAuthenticated ? (
				<>
					<div className="rn-purse">
						<button
							aria-label={`${progress.ducks} ducks. Open the Duck Pass`}
							data-sound="quack"
							onClick={onOpenDuckPass}
							title="Ducks: earned for fast mission clears. They unlock Duck Pass rewards."
							type="button"
						>
							<Image
								alt=""
								height={24}
								src={DUCK_JOURNAL_IMAGE_URL}
								width={24}
							/>
							{formatNumber(progress.ducks)}
							<small>{progress.ducks === 1 ? "duck" : "ducks"}</small>
						</button>
						<span
							aria-label={`${spellShards} Spell Shards`}
							role="img"
							title="Spell Shards: earned when you level up. Spend them on spells in the Store."
						>
							<Image
								alt=""
								height={24}
								src={SPELL_SHARD_IMAGE_URL}
								unoptimized
								width={24}
							/>
							{formatNumber(spellShards)}
							<small>shards</small>
						</span>
						<PurseBars
							enabled={online}
							onOpenStore={() => onOpenTab("shop")}
						/>
					</div>
					<button
						aria-current={pageWhen(tab === "pass")}
						aria-label={`Season pass, level ${progress.seasonPassLevel}`}
						className="rn-btn rn-btn--sm rn-mast__pass"
						onClick={() => onOpenTab("pass")}
						title={`Season pass level ${progress.seasonPassLevel} of ${progress.seasonPassMaxLevel}. Earn XP this season to level it; every level unlocks a reward.`}
						type="button"
					>
						<LevelBadge
							level={progress.seasonPassLevel}
							size="sm"
							tone="pass"
						/>
						Pass
					</button>
				</>
			) : null}
			{online ? null : (
				<span
					aria-live="polite"
					className="rn-mast__note"
					data-offline="true"
					role="status"
				>
					<span className="rn-tag rn-tag--red">Offline</span>
					{dataAt ? ` Saved ${formatSavedAt(dataAt)}` : null}
				</span>
			)}
			{isAuthenticated && online ? <NotificationBell /> : null}
			{player ? (
				<button
					className="rn-chip"
					data-auth-state="signed-in"
					onClick={() => onOpenTab("inventory")}
					type="button"
				>
					<span className="rn-chip__face">
						{/* The Steam picture is on Steam's servers. */}
						{player.image && online ? (
							<Image
								alt=""
								height={38}
								src={player.image}
								unoptimized
								width={38}
							/>
						) : null}
						<Image
							alt={`${seasonBadge.grade} level ${seasonBadge.level}`}
							className="rn-chip__badge"
							height={26}
							src={localBadgeAsset(seasonBadge.imageUrl)}
							unoptimized
							width={26}
						/>
					</span>
					<span>
						<b style={chipPaint ? { color: chipPaint } : undefined}>
							{(player.name || "Mercenary").replace("Mercenary ", "")}
						</b>
						<small
							title={`Level ${progress.seasonLevel} this season, level ${progress.careerLevel} over your whole career`}
						>
							Season Lv {progress.seasonLevel} · Career Lv{" "}
							{progress.careerLevel}
						</small>
					</span>
				</button>
			) : null}
			{authPending && online ? (
				<span
					aria-live="polite"
					className="rn-mast__note"
					data-auth-state="loading"
					role="status"
				>
					Checking Steam
				</span>
			) : null}
			{checkFailed ? (
				<SessionCheckFailed onRetry={() => session.refetch()} />
			) : null}
			{/* Signing in goes through Steam, which needs a connection. */}
			{authPending || isAuthenticated || !online || checkFailed ? null : (
				<div data-auth-state="signed-out">
					<SteamSignInButton label="Sign in with Steam" />
				</div>
			)}
		</header>
	);
}
