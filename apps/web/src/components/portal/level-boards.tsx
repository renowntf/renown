"use client";

// Level boards on Stats > Leaderboards: Class level (one per class), All
// classes, Weapon level (one per weapon) and Quartermaster (one per class).
// A class picker and a weapon picker choose the board; the address says
// which one is open (`/records?view=leaderboards&board=class&class=pyro`), so the Classes and
// weapons rows can link straight to a board.
//
// Each is a board (board-gate.tsx): the pickers list only the boards with
// rows, from one read of the level picks (board-entities-store.ts), and a
// picker with one option left gives way to the board's own title.

import {
	LEVEL_CLASSES,
	LEVEL_SCOPE_KINDS,
	type LeaderboardScope,
	type LevelBoardScope,
	type LevelPicksAnswer,
	levelBoardHasRows,
	type MasteryClassId,
	pickerShown,
	pickShown,
	weaponById,
	weaponsOfClass,
} from "@renown/game-data";
import Image from "next/image";
import { useCallback, useContext, useEffect, useId, useState } from "react";
import { levelPicksRead } from "../board-entities-store";
import { Board, useBoardsShown } from "../board-gate";
import { ClassMark } from "../class-mark";
import {
	FIRST_BOARD,
	LEVEL_BOARD_CHOICES,
	type LevelBoardRoute,
	levelBoardDetail,
	levelBoardNote,
	levelBoardRoute,
	levelBoardTitle,
	levelBoardValue,
	type OpenBoard,
	parseOpenBoard,
	writeOpenBoard,
} from "../level-boards-view";
import { useShared } from "../shared-answer";
import { recordsHref } from "../timer-view";
import { useLevelBoard } from "../use-level-board";
import { Podium, type PodiumPlace } from "./podium";
import { RecordsLink } from "./records-parts";
import { RecordsRegion, RegionEmpty } from "./region-filter";
import { TfDropdown } from "./tf-dropdown";

import "../../styles/level-boards.css";

/** The open board, kept in the page's address: a level board, or one of the
 *  four leaderboards. */
export function useOpenBoard(): {
	level: LevelBoardRoute | null;
	scope: LeaderboardScope;
	setLevel: (route: LevelBoardRoute) => void;
	setScope: (scope: LeaderboardScope) => void;
} {
	const [board, setBoard] = useState<OpenBoard>(FIRST_BOARD);
	useEffect(() => {
		const read = () => setBoard(parseOpenBoard(window.location.search));
		read();
		window.addEventListener("popstate", read);
		return () => window.removeEventListener("popstate", read);
	}, []);
	const open = useCallback((next: OpenBoard) => {
		setBoard(next);
		writeOpenBoard(next);
	}, []);
	const picked =
		typeof board === "string"
			? { level: null, scope: board }
			: { level: board, scope: FIRST_BOARD };
	return { ...picked, setLevel: open, setScope: open };
}

/** The level boards with rows: the picks the API answered, the scopes
 *  that have a board with rows, and the first such board. */
export interface LevelChoices {
	first: LevelBoardRoute | null;
	open: LevelBoardScope[];
	picks: LevelPicksAnswer;
}

/** The classes whose board of this scope has rows. */
function classesWithRows(
	picks: LevelPicksAnswer,
	scope: LevelBoardScope
): MasteryClassId[] {
	return LEVEL_CLASSES.map((entry) => entry.id).filter((classId) =>
		scope === "weapon"
			? weaponsOfClass(classId).some((weapon) =>
					picks.weapon.includes(weapon.id)
				)
			: levelBoardHasRows(picks, scope, classId)
	);
}

/** The weapons of a class whose board has rows. */
function weaponsWithRows(picks: LevelPicksAnswer, classId: MasteryClassId) {
	return weaponsOfClass(classId).filter((weapon) =>
		picks.weapon.includes(weapon.id)
	);
}

/**
 * A route made to land on a board with rows: the class and weapon asked for
 * while their board has rows, else the first that has. Null when the scope
 * has none.
 */
export function routeWithRows(
	picks: LevelPicksAnswer,
	route: LevelBoardRoute
): LevelBoardRoute | null {
	if (route.scope === "classes") {
		return picks.classes ? route : null;
	}
	const classId = pickShown(classesWithRows(picks, route.scope), route.classId);
	if (classId === null) {
		return null;
	}
	if (route.scope !== "weapon") {
		return levelBoardRoute(route.scope, classId);
	}
	const weapons = weaponsWithRows(picks, classId).map((weapon) => weapon.id);
	const weaponId =
		classId === route.classId && route.weaponId
			? pickShown(weapons, route.weaponId)
			: (weapons[0] ?? null);
	return levelBoardRoute("weapon", classId, weaponId);
}

/** The level boards with rows, read once for every option. */
export function useLevelChoices(): LevelChoices {
	const picks = useShared(levelPicksRead).value;
	const shown = useBoardsShown();
	const open = LEVEL_BOARD_CHOICES.map((choice) => choice.id).filter((scope) =>
		shown(
			LEVEL_SCOPE_KINDS[scope],
			classesWithRows(picks, scope).length +
				(scope === "classes" && picks.classes ? 1 : 0)
		)
	);
	const [first] = open;
	return {
		first: first ? routeWithRows(picks, levelBoardRoute(first)) : null,
		open,
		picks,
	};
}

/** The level board choices with rows, for the Leaderboards picker. */
export function LevelBoardPicks({
	choices,
	onPick,
	route,
}: {
	choices: LevelChoices;
	onPick: (route: LevelBoardRoute) => void;
	route: LevelBoardRoute | null;
}) {
	return (
		<>
			{LEVEL_BOARD_CHOICES.filter((choice) =>
				choices.open.includes(choice.id)
			).map((choice) => (
				<button
					aria-selected={route?.scope === choice.id}
					className={route?.scope === choice.id ? "is-on" : ""}
					key={choice.id}
					onClick={() => {
						const next = routeWithRows(
							choices.picks,
							levelBoardRoute(choice.id, route?.classId, route?.weaponId)
						);
						if (next) {
							onPick(next);
						}
					}}
					role="tab"
					type="button"
				>
					{choice.label}
				</button>
			))}
		</>
	);
}

function ClassPicker({
	classId,
	classes,
	onPick,
}: {
	classId: MasteryClassId;
	classes: readonly MasteryClassId[];
	onPick: (classId: MasteryClassId) => void;
}) {
	if (!pickerShown(classes)) {
		return null;
	}
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips
		<div
			aria-label="Class"
			className="rn-picks wm-picks lb-classes"
			role="group"
		>
			{LEVEL_CLASSES.filter((entry) => classes.includes(entry.id)).map(
				(entry) => (
					<button
						aria-label={entry.label}
						aria-pressed={classId === entry.id}
						className={classId === entry.id ? "is-on" : ""}
						key={entry.id}
						onClick={() => onPick(entry.id)}
						title={entry.label}
						type="button"
					>
						<ClassMark classId={entry.id} named seat="tile" size={32} />
					</button>
				)
			)}
		</div>
	);
}

function WeaponPicker({
	onPick,
	weaponId,
	weapons,
}: {
	onPick: (weaponId: string) => void;
	weaponId: string | null;
	weapons: readonly { id: string; name: string }[];
}) {
	const labelId = useId();
	const weapon = weaponId ? weaponById(weaponId) : undefined;
	if (!pickerShown(weapons)) {
		return null;
	}
	return (
		<div className="lb-weapon">
			<span aria-hidden="true" className="lb-weapon__icon">
				{weapon ? (
					<Image
						alt=""
						height={128}
						src={weapon.icon}
						unoptimized
						width={128}
					/>
				) : null}
			</span>
			<span className="lb-weapon__label" id={labelId}>
				Weapon
			</span>
			<TfDropdown
				label="Weapon"
				labelId={labelId}
				onChange={onPick}
				options={weapons.map((entry) => ({
					label: entry.name,
					value: entry.id,
				}))}
				size="sm"
				value={weaponId}
			/>
		</div>
	);
}

function playerHref(steamId: string): string {
	return recordsHref({ kind: "player", steamId });
}

/** The open level board: its pickers, podium and rows. */
export function LevelBoardPanel({
	choices,
	mySteamId,
	onRoute,
	route: asked,
}: {
	choices: LevelChoices;
	/** The signed-in merc, to mark their row; null for a guest. */
	mySteamId: string | null;
	onRoute: (route: LevelBoardRoute) => void;
	route: LevelBoardRoute;
}) {
	const route = routeWithRows(choices.picks, asked) ?? asked;
	const region = useContext(RecordsRegion);
	const board = useLevelBoard(route, region ? { region } : {});
	const entries = board.status === "ready" ? board.entries : [];
	const podiumClass: string | undefined =
		route.scope === "classes" ? undefined : route.classId;
	const places: PodiumPlace[] = entries.slice(0, 3).map((entry) => {
		const shown = levelBoardValue(entry);
		return {
			classId: podiumClass,
			detail: levelBoardDetail(entry, route) || undefined,
			href: playerHref(entry.steamId),
			key: `${route.scope}-${entry.rank}-${entry.steamId}`,
			name: entry.displayName,
			plainName: entry.displayName,
			steamId: entry.steamId,
			unit: shown.unit,
			value: shown.value,
			you: entry.steamId === mySteamId,
		};
	});
	const rows = entries.slice(3, 20);
	const scope: LevelBoardScope = route.scope;
	const pick = (next: LevelBoardRoute) =>
		onRoute(routeWithRows(choices.picks, next) ?? next);
	return (
		<div className="lb-board" data-scope={scope}>
			<div className="lb-pick">
				{scope === "classes" ? null : (
					<ClassPicker
						classes={classesWithRows(choices.picks, scope)}
						classId={route.classId}
						onPick={(classId) =>
							pick(levelBoardRoute(scope, classId, route.weaponId))
						}
					/>
				)}
				{scope === "weapon" ? (
					<WeaponPicker
						onPick={(weaponId) =>
							pick(levelBoardRoute(scope, route.classId, weaponId))
						}
						weaponId={route.weaponId}
						weapons={weaponsWithRows(choices.picks, route.classId)}
					/>
				) : null}
			</div>
			{region && board.status === "ready" && entries.length === 0 ? (
				<RegionEmpty region={region} />
			) : null}
			{/* The board itself: nothing while it loads, fails or has no rows. */}
			<Board kind={LEVEL_SCOPE_KINDS[scope]} rows={entries}>
				<p className="lb-title">
					<b>{levelBoardTitle(route)}</b>
					<small>{levelBoardNote(route)}</small>
				</p>
				<Podium
					entries={places}
					key={`${scope}-${route.classId}-${route.weaponId}`}
				/>
				{rows.length > 0 ? (
					<ol className="rn-rows lb-rows" start={rows[0]?.rank}>
						{rows.map((entry) => {
							const shown = levelBoardValue(entry);
							const detail = levelBoardDetail(entry, route);
							const you = entry.steamId === mySteamId;
							return (
								<li
									className={`rn-row ${you ? "is-on" : ""}`}
									key={entry.steamId}
								>
									<span className="rn-row__pos" data-rank={entry.rank}>
										{entry.rank}
									</span>
									<span className="rn-row__name">
										<RecordsLink href={playerHref(entry.steamId)}>
											{entry.displayName}
										</RecordsLink>
										{detail ? <small>{detail}</small> : null}
									</span>
									<span className="rn-row__value">
										{shown.value}
										<small>{shown.unit}</small>
									</span>
								</li>
							);
						})}
					</ol>
				) : null}
			</Board>
		</div>
	);
}
