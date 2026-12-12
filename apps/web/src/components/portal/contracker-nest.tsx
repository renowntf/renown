"use client";

// The ConTracker's folders on its glass (contracker-pda.tsx), the way the
// game nests its contract map: ".\root" is a screen of folders, each one the
// game's stack of orange folders with its name over a white line and what it
// holds ("Completed", "Available", and "Active" on the one your work is in).
// A folder opens a map of its contracts with "<< back" in the corner and the
// path grown by one, and a folder on that map opens a deeper one, hanging off
// the chain on a dashed line. A node that is not open yet is grey under a
// padlock. The picked contract opens as the game's contract card, as today's
// orders do (contracker-sheet.tsx). What is filed where:
// contracker-folders.ts. Where things sit: contracker-nest-layout.ts.
// Styles: styles/rotation/contracker-folders.css.

import type { PortalSnapshot } from "@renown/game-data";
import {
	type CSSProperties,
	type RefObject,
	useCallback,
	useMemo,
	useState,
} from "react";

import type { ContractRotation } from "../contract-rotation";
import {
	type Folder,
	folderActive,
	folderAt,
	folderCount,
	folderTree,
	HOME_PATH,
	type NestContract,
	nestPick,
} from "./contracker-folders";
import type { MapSpot } from "./contracker-map";
import { nestLayout, screenFlip } from "./contracker-nest-layout";
import { flashStatic } from "./contracker-power";
import { PrizeTiles } from "./contracker-prizes";
import { classes, Head, Links, Node, Star } from "./contracker-screen";
import { PointsBar, Star as SheetStar } from "./contracker-sheet";
import { Breakable, progressPercent } from "./shared";

/** Where the device is in its folders, and the ways to move through them.
 * Every move tunes the screen through a burst of static, as the game does
 * between regions. */
export function useFolders(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	/** Today's orders, or null while none are posted. */
	rotation: ContractRotation | null,
	tv: RefObject<HTMLDivElement | null>
) {
	const [asked, setAsked] = useState(HOME_PATH);
	const [pickedId, setPickedId] = useState<string | null>(null);
	const tree = useMemo(() => {
		const posted = rotation
			? [...rotation.daily.contracts, ...rotation.weekly.contracts]
			: [];
		return folderTree(snapshot, authenticated, {
			done: authenticated ? posted.filter((entry) => entry.done).length : 0,
			total: posted.length,
		});
	}, [authenticated, rotation, snapshot]);
	// A path the tree no longer holds (an event that ended): the root.
	const found = folderAt(tree, asked);
	const here = found ?? tree;
	const path = found ? asked : [];
	const go = useCallback(
		(next: readonly string[]) => {
			flashStatic(tv.current);
			setAsked(next);
			setPickedId(null);
		},
		[tv]
	);
	return {
		back: () => go(path.slice(0, -1)),
		/** The folder on the glass, or null while it shows today's orders. */
		folder: here.posted ? null : here,
		open: (name: string) => go([...path, name]),
		path,
		pick: setPickedId,
		picked: here.posted ? null : nestPick(here, pickedId),
		top: () => go([]),
	};
}

/** How far along the folder on the glass is, 0 to 100: the picked contract's
 * points, or on a screen of folders how much of them is done. Null (signed
 * out) leaves the needle out. */
export function nestNeedle(
	authenticated: boolean,
	folder: Folder,
	picked: NestContract | null
): number | null {
	if (!authenticated) {
		return null;
	}
	if (picked) {
		return progressPercent(picked.progress, picked.goal);
	}
	const count = folderCount(folder);
	return progressPercent(count.completed, count.total);
}

/** The game's folder icon: a stack of three orange folders. */
/** What joins the parts of a contract's pay (playlist-data.ts, rewardLine):
 * the card writes each part on a line of its own. */
const PAY_BREAK = " · ";

const FOLDER_ICON = (
	<svg aria-hidden="true" className="ct-folder__icon" viewBox="0 0 46 50">
		<path className="ct-folder__leaf" d="M16 5l10 4.5v3l18 8V40L16 27.5z" />
		<path className="ct-folder__leaf" d="M11 9l10 4.5v3l18 8V44L11 31.5z" />
		<path d="M6 13l10 4.5v3l18 8V48L6 35.5z" />
	</svg>
);

function FolderKey({
	authenticated,
	folder,
	onOpen,
	spot,
}: {
	authenticated: boolean;
	folder: Folder;
	onOpen: (name: string) => void;
	spot: MapSpot | undefined;
}) {
	const { name } = folder;
	const open = useCallback(() => onOpen(name), [name, onOpen]);
	const count = folderCount(folder);
	const active = folderActive(folder);
	return (
		<button
			aria-label={`Folder ${folder.name}: ${count.total} contracts`}
			className={classes("ct-folder", active && "is-active")}
			data-sound="map-open"
			data-sound-hover={active ? "ping-progress" : "ping-available"}
			onClick={open}
			style={spot ? { left: `${spot.x}%`, top: `${spot.y}%` } : undefined}
			type="button"
		>
			{FOLDER_ICON}
			<span aria-hidden="true" className="ct-folder__words">
				<b className="ct-folder__name">{folder.name}</b>
				{authenticated ? (
					<>
						<span className="ct-folder__long">
							Completed: {count.completed}
						</span>
						<span className="ct-folder__long">
							Available: {count.available}
						</span>
						<span className="ct-folder__brief">
							{count.completed}/{count.total} done
						</span>
					</>
				) : (
					<span>
						<span className="ct-folder__long">Contracts: </span>
						{count.total}
						<span className="ct-folder__brief"> contracts</span>
					</span>
				)}
				{active ? (
					<span className="ct-folder__active ct-folder__long">Active</span>
				) : null}
			</span>
		</button>
	);
}

/** A folder's contract as a node on its map. */
function NestNode({
	contract,
	onPick,
	picked,
	spot,
}: {
	contract: NestContract;
	onPick: (id: string) => void;
	picked: boolean;
	spot: MapSpot | undefined;
}) {
	const { id } = contract;
	const pick = useCallback(() => onPick(id), [id, onPick]);
	return (
		<Node
			done={contract.done}
			fill={progressPercent(contract.progress, contract.goal)}
			icon={contract.icon}
			label={contract.label}
			locked={contract.locked}
			onPick={pick}
			picked={picked}
			spot={spot}
			variant="nest"
		/>
	);
}

/** The strip along the bottom, for the folder on the glass. A wide device
 * only, as on today's orders. */
function NestStrip({
	authenticated,
	folder,
}: {
	authenticated: boolean;
	folder: Folder;
}) {
	const count = folderCount(folder);
	const { locked } = count;
	return (
		<p className="ct-strip">
			<span>
				<Star lit />:{" "}
				{authenticated
					? `${count.completed}/${count.total} done`
					: `${count.total} contracts`}
			</span>
			{folder.folders.length > 0 ? (
				<span>
					<Star lit />: {folder.folders.length} folders
				</span>
			) : null}
			{locked > 0 ? (
				<span className="ct-strip__all">
					<Star lit={false} />: {locked} locked
				</span>
			) : null}
		</p>
	);
}

/** A folder on the glass: the way back and the path, its folders, its
 * contracts as a chain of nodes, and the strip. */
export function NestScreen({
	authenticated,
	folder,
	onBack,
	onOpen,
	onPick,
	path,
	shown,
}: {
	authenticated: boolean;
	folder: Folder;
	onBack: () => void;
	onOpen: (name: string) => void;
	onPick: (id: string) => void;
	path: readonly string[];
	/** The picked contract, or null on a screen of folders only. */
	shown: NestContract | null;
}) {
	const layout = nestLayout(
		folder.contracts.length,
		folder.folders.length,
		screenFlip(path)
	);
	const picked = shown
		? (layout.nodes[folder.contracts.indexOf(shown)] ?? null)
		: null;
	return (
		<>
			<Head onBack={path.length > 0 ? onBack : null} path={path} />
			<div
				className={classes("ct-map", "ct-map--nest", !shown && "ct-map--open")}
				// A new screen: its nodes and folders come in afresh.
				key={path.join("/")}
			>
				<Links chains={layout.chains} dashes={layout.dashes} picked={picked} />
				{folder.folders.map((inner, index) => (
					<FolderKey
						authenticated={authenticated}
						folder={inner}
						key={inner.name}
						onOpen={onOpen}
						spot={layout.folders[index]}
					/>
				))}
				{folder.contracts.map((contract, index) => (
					<NestNode
						contract={contract}
						key={contract.id}
						onPick={onPick}
						picked={contract === shown}
						spot={layout.nodes[index]}
					/>
				))}
			</div>
			<NestStrip authenticated={authenticated} folder={folder} />
		</>
	);
}

/** The card's state, as the game colours it: grey while nobody tracks it or
 * it is locked, orange while it counts for you, green once it is done. */
function cardState(
	authenticated: boolean,
	contract: NestContract
): string | false {
	if (!authenticated || contract.locked) {
		return false;
	}
	return contract.done ? "is-done" : "is-live";
}

/** How far along the contract is, on the card: why it is shut, the way to
 * have it tracked, or the points bar. */
function progressRow(authenticated: boolean, contract: NestContract) {
	if (contract.locked) {
		return (
			<p className="ct-page__locked">Opens when the rank before it is done</p>
		);
	}
	if (!authenticated) {
		return <p className="ct-page__locked">Sign in to see your progress</p>;
	}
	return <PointsBar goal={contract.goal} value={contract.progress} />;
}

/** A folder's contract, laid out like the game's contract card. */
export function NestSheet({
	authenticated,
	contract,
}: {
	authenticated: boolean;
	contract: NestContract;
}) {
	return (
		<section
			aria-label={contract.title}
			className={classes("ct-page", cardState(authenticated, contract))}
		>
			<p aria-hidden="true" className="ct-page__bar">
				{contract.title}
			</p>
			<p className="ct-band">{contract.kind}</p>
			<div className="ct-page__head">
				<h3 className="ct-page__name">
					<Breakable text={contract.title} />
				</h3>
				<i
					aria-hidden="true"
					className="ct-page__glyph"
					style={{ "--ct-icon": `url("${contract.icon}")` } as CSSProperties}
				/>
				{contract.where ? (
					<p className="ct-page__where">{contract.where}</p>
				) : null}
			</div>
			<p className="ct-band">Objectives</p>
			<ul className="ct-objs">
				<li className="ct-obj">
					<small>Primary:</small>
					<SheetStar done={contract.done} />
					<span>{contract.task}</span>
				</li>
				<li className="ct-obj ct-obj--bar">
					{progressRow(authenticated, contract)}
				</li>
			</ul>
			{contract.pay ? (
				<>
					<p className="ct-band">Rewards</p>
					<div className="ct-page__pay">
						{contract.prizes.length > 0 ? (
							<PrizeTiles prizes={contract.prizes} />
						) : (
							<b className="ct-page__prize">
								{contract.pay.split(PAY_BREAK).map((line) => (
									<span key={line}>{line}</span>
								))}
							</b>
						)}
					</div>
				</>
			) : null}
		</section>
	);
}
