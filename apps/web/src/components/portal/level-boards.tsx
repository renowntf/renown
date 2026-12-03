"use client";

// Level boards on Stats > Leaderboards: Class level (one per class), All
// classes, Weapon level (one per weapon) and Quartermaster (one per class).
// A class picker and a weapon picker choose the board; the address says
// which one is open (`/stats?board=class&class=pyro`), so the Classes and
// weapons rows can link straight to a board.

import type { LevelBoardScope, MasteryClassId } from "@renown/game-data";
import { LEVEL_CLASSES, weaponById, weaponsOfClass } from "@renown/game-data";
import Image from "next/image";
import { useEffect, useState } from "react";

import {
	LEVEL_BOARD_CHOICES,
	type LevelBoardRoute,
	levelBoardDetail,
	levelBoardNote,
	levelBoardRoute,
	levelBoardTitle,
	levelBoardValue,
	parseLevelBoardRoute,
	searchWithBoard,
} from "../level-boards-view";
import { recordsHref } from "../timer-view";
import { useLevelBoard } from "../use-level-board";
import { Podium, type PodiumPlace } from "./podium";
import { CLASS_ICON_URLS, EmptyState } from "./shared";

import "../../styles/level-boards.css";

/** The open level board, kept in the page's address. */
export function useLevelBoardRoute(): [
	LevelBoardRoute | null,
	(route: LevelBoardRoute | null) => void,
] {
	const [route, setRoute] = useState<LevelBoardRoute | null>(null);
	useEffect(() => {
		const read = () => setRoute(parseLevelBoardRoute(window.location.search));
		read();
		window.addEventListener("popstate", read);
		return () => window.removeEventListener("popstate", read);
	}, []);
	function open(next: LevelBoardRoute | null) {
		setRoute(next);
		const { hash, pathname, search } = window.location;
		window.history.replaceState(
			null,
			"",
			`${pathname}${searchWithBoard(search, next)}${hash}`
		);
	}
	return [route, open];
}

/** The four board choices, for the Leaderboards picker. */
export function LevelBoardPicks({
	onPick,
	route,
}: {
	onPick: (route: LevelBoardRoute) => void;
	route: LevelBoardRoute | null;
}) {
	return (
		<>
			{LEVEL_BOARD_CHOICES.map((choice) => (
				<button
					aria-selected={route?.scope === choice.id}
					className={route?.scope === choice.id ? "is-on" : ""}
					key={choice.id}
					onClick={() =>
						onPick(levelBoardRoute(choice.id, route?.classId, route?.weaponId))
					}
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
	onPick,
}: {
	classId: MasteryClassId;
	onPick: (classId: MasteryClassId) => void;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips
		<div
			aria-label="Class"
			className="rn-picks wm-picks lb-classes"
			role="group"
		>
			{LEVEL_CLASSES.map((entry) => (
				<button
					aria-label={entry.label}
					aria-pressed={classId === entry.id}
					className={classId === entry.id ? "is-on" : ""}
					key={entry.id}
					onClick={() => onPick(entry.id)}
					title={entry.label}
					type="button"
				>
					<Image
						alt=""
						height={32}
						src={CLASS_ICON_URLS[entry.id] ?? ""}
						unoptimized
						width={32}
					/>
				</button>
			))}
		</div>
	);
}

function WeaponPicker({
	classId,
	onPick,
	weaponId,
}: {
	classId: MasteryClassId;
	onPick: (weaponId: string) => void;
	weaponId: string | null;
}) {
	const weapon = weaponId ? weaponById(weaponId) : undefined;
	return (
		<label className="lb-weapon">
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
			<span className="lb-weapon__label">Weapon</span>
			<select
				className="rn-input"
				onChange={(event) => onPick(event.target.value)}
				value={weaponId ?? ""}
			>
				{weaponsOfClass(classId).map((entry) => (
					<option key={entry.id} value={entry.id}>
						{entry.name}
					</option>
				))}
			</select>
		</label>
	);
}

function playerHref(steamId: string): string {
	return recordsHref({ kind: "player", steamId });
}

/** The open level board: its pickers, podium and rows. */
export function LevelBoardPanel({
	myName,
	onRoute,
	route,
}: {
	/** The signed-in merc's name, lower case, to mark their row. */
	myName: string;
	onRoute: (route: LevelBoardRoute) => void;
	route: LevelBoardRoute;
}) {
	const board = useLevelBoard(route);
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
			you: myName !== "" && entry.displayName.trim().toLowerCase() === myName,
		};
	});
	const rows = entries.slice(3, 20);
	const scope: LevelBoardScope = route.scope;
	return (
		<div className="lb" data-scope={scope}>
			<div className="lb-pick">
				{scope === "classes" ? null : (
					<ClassPicker
						classId={route.classId}
						onPick={(classId) =>
							onRoute(levelBoardRoute(scope, classId, route.weaponId))
						}
					/>
				)}
				{scope === "weapon" ? (
					<WeaponPicker
						classId={route.classId}
						onPick={(weaponId) =>
							onRoute(levelBoardRoute(scope, route.classId, weaponId))
						}
						weaponId={route.weaponId}
					/>
				) : null}
			</div>
			<p className="lb-title">
				<b>{levelBoardTitle(route)}</b>
				<small>{levelBoardNote(route)}</small>
			</p>
			{board.status === "missing" ? (
				<EmptyState title="This board is not open yet">
					The level boards fill in once the servers count class and weapon
					levels.
				</EmptyState>
			) : (
				<Podium
					entries={places}
					key={`${scope}-${route.classId}-${route.weaponId}`}
					loading={board.status === "loading"}
					openLabel="Level up to take it"
				/>
			)}
			{rows.length > 0 ? (
				<ol className="rn-rows lb-rows" start={rows[0]?.rank}>
					{rows.map((entry) => {
						const shown = levelBoardValue(entry);
						const detail = levelBoardDetail(entry, route);
						const you =
							myName !== "" &&
							entry.displayName.trim().toLowerCase() === myName;
						return (
							<li
								className={`rn-row ${you ? "is-on" : ""}`}
								key={entry.steamId}
							>
								<span className="rn-row__pos" data-rank={entry.rank}>
									{entry.rank}
								</span>
								<span className="rn-row__name">
									<a href={playerHref(entry.steamId)}>{entry.displayName}</a>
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
		</div>
	);
}
