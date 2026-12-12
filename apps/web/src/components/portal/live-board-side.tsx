// The live board's side column: what the match has paid so far (and an
// Expedition's haul and way out), then the contracts it moved, if any.

import type { LiveMatchExtraction, LiveMatchPlayer } from "@renown/game-data";
import Image from "next/image";

import { progressLine } from "../playlist-data";
import { ordinal } from "../timer-words";
import { SlipPay } from "./contract-pay";
import type { BoardContract } from "./live-board-rules";
import {
	Breakable,
	DUCK_JOURNAL_IMAGE_URL,
	formatDuration,
	formatNumber,
	Meter,
	MVM_CASH_IMAGE_URL,
	Rule,
} from "./shared";

const MAX_CONTRACTS = 4;

/** The contracts this match moved. Nothing at all while it has moved none:
 * an empty box would only fill the column. */
function LiveContracts({
	contracts,
	onOpenContracts,
}: {
	contracts: readonly BoardContract[];
	onOpenContracts: () => void;
}) {
	if (contracts.length === 0) {
		return null;
	}
	return (
		<>
			<Rule note="This match">Your contracts</Rule>
			<ul className="rn-slips">
				{contracts.slice(0, MAX_CONTRACTS).map((row) => (
					<li
						className={`rn-slip ${row.done ? "is-done" : ""}`}
						key={row.contract.id}
					>
						<div className="rn-slip__body">
							<b>
								<Breakable text={row.contract.title} />
							</b>
							<Meter max={row.contract.goal} value={row.contract.progress} />
							<small>
								{progressLine(row.contract)}
								{row.gained > 0 ? (
									<em className="lv-gain">+{formatNumber(row.gained)}</em>
								) : null}
							</small>
						</div>
						<SlipPay reward={row.contract.reward} />
						{row.done ? <span className="rn-stamp">Paid</span> : null}
					</li>
				))}
			</ul>
			<button
				className="rn-btn rn-btn--sm pl-more"
				onClick={onOpenContracts}
				type="button"
			>
				All contracts
			</button>
		</>
	);
}

/** The Teleporter tile: the time left while it is open, else how many
 * cleared waves away the next one is. 0 waves means it opens when the next
 * wave starts; null means the open one has just run out. */
function ExtractionState({
	left,
	waves,
}: {
	left: number;
	waves: number | null;
}) {
	if (left > 0) {
		return (
			<dd>
				<span role="timer">{formatDuration(left)}</span>
				<small>open</small>
			</dd>
		);
	}
	if (waves === null) {
		return <dd>Closed</dd>;
	}
	if (waves < 1) {
		return <dd>Next wave</dd>;
	}
	return (
		<dd>
			{waves}
			<small>{waves === 1 ? "wave away" : "waves away"}</small>
		</dd>
	);
}

export function LiveSide({
	contracts,
	ducksEarned,
	extraction,
	extractionLeft,
	haul,
	onOpenContracts,
	players,
	xpEarned,
}: {
	contracts: readonly BoardContract[];
	ducksEarned: number;
	/** Expeditions only: null in every other mode. */
	extraction: LiveMatchExtraction | null;
	/** Seconds the open Teleporter has left by the page's clock, else 0. */
	extractionLeft: number;
	haul: number;
	onOpenContracts: () => void;
	/** The squad by damage, as the board lists it. */
	players: readonly LiveMatchPlayer[];
	xpEarned: number;
}) {
	const you = players.find((player) => player.isYou);
	const damagePlace = you ? players.indexOf(you) + 1 : 0;
	return (
		<div className="lv-side">
			<Rule note="So far">This match</Rule>
			<dl className="rn-panel lv-haul">
				<div className="is-gold">
					<dt>XP this match</dt>
					<dd>
						<Image alt="" height={40} src={MVM_CASH_IMAGE_URL} width={40} />
						{formatNumber(xpEarned)}
					</dd>
				</div>
				<div>
					<dt>Ducks so far</dt>
					<dd>
						<Image alt="" height={34} src={DUCK_JOURNAL_IMAGE_URL} width={34} />
						{formatNumber(ducksEarned)}
					</dd>
				</div>
				{extraction ? (
					<>
						<div data-testid="live-haul">
							<dt>Haul at risk</dt>
							<dd>
								{formatNumber(haul)}
								<small>XP</small>
							</dd>
						</div>
						<div
							className={extractionLeft > 0 ? "is-gold" : ""}
							data-testid="live-extraction"
						>
							<dt>Extraction</dt>
							<ExtractionState
								left={extractionLeft}
								// Open in the last report, over by the page's clock.
								waves={extraction.open ? null : extraction.inWaves}
							/>
						</div>
					</>
				) : null}
				{you ? (
					<>
						<div>
							<dt>Your money</dt>
							<dd>${formatNumber(you.credits)}</dd>
						</div>
						<div>
							<dt>Damage rank</dt>
							<dd>
								{ordinal(damagePlace)}
								<small>of {players.length}</small>
							</dd>
						</div>
					</>
				) : null}
			</dl>
			<LiveContracts contracts={contracts} onOpenContracts={onOpenContracts} />
		</div>
	);
}
