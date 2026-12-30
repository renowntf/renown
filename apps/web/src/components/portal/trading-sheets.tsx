"use client";

// The two sheets of the trading post: reporting or blocking a merc, and your
// own choices, with the mercs you blocked. On a phone each is the bottom
// drawer (PartySheet).

import {
	CHAT_REPORT_REASON_LABELS,
	CHAT_REPORT_REASONS,
	type ChatReportReason,
	TRADE_BLOCKS_MAX,
	TRADE_REPORT_NOTE_MAX,
	type TradeBoard,
	type TradePlayer,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import { blockTrader, hideTradeGoods, reportTrade } from "../use-trades";
import { PartySheet, SheetHead } from "./party-parts";
import { type DropdownOption, TfDropdown } from "./tf-dropdown";
import { problemOf } from "./trade-desk-rules";
import { Face } from "./trade-parts";

import "../../styles/party.css";
import "../../styles/matchmaking-settings.css";

/** The offer or live trade a report is about, and the merc in it. */
export interface ReportTarget {
	partner: TradePlayer;
	tradeId: string;
}

const REASONS: DropdownOption<ChatReportReason>[] = CHAT_REPORT_REASONS.map(
	(entry) => ({ label: CHAT_REPORT_REASON_LABELS[entry], value: entry })
);

/** Runs one call; a refusal is read out. True when it worked. */
function useCall() {
	const [busy, setBusy] = useState(false);
	async function run(call: () => Promise<void>, done: string) {
		setBusy(true);
		let worked = false;
		try {
			await call();
			worked = true;
			toast.success(done);
		} catch (error) {
			playSound("error");
			toast.error(problemOf(error));
		}
		setBusy(false);
		return worked;
	}
	return { busy, run };
}

/** Tell the admins about a merc, or stop hearing from them. */
export function TradeReportSheet({
	onBlocked,
	onClose,
	target,
}: {
	/** The board is read again: their offers are gone. */
	onBlocked: () => void;
	onClose: () => void;
	target: ReportTarget;
}) {
	const [reason, setReason] = useState<ChatReportReason>("spam");
	const [note, setNote] = useState("");
	const { busy, run } = useCall();
	const { partner, tradeId } = target;
	const name = partner.displayName;

	async function send(event: FormEvent) {
		event.preventDefault();
		if (
			await run(
				() => reportTrade({ id: tradeId, note: note.trim(), reason }),
				"Reported. An admin will look at it."
			)
		) {
			onClose();
		}
	}
	async function block() {
		if (
			await run(
				() => blockTrader(partner.id, true),
				`${name} can no longer trade with you`
			)
		) {
			onBlocked();
			onClose();
		}
	}

	return (
		<PartySheet className="mm" label="Report or block" onClose={onClose}>
			<SheetHead label="Trading post" onClose={onClose}>
				Report or block
			</SheetHead>
			<form className="tp-sheet" data-testid="trade-report" onSubmit={send}>
				<TfDropdown
					label={`What is wrong with ${name}`}
					onChange={setReason}
					options={REASONS}
					size="sm"
					value={reason}
				/>
				<label>
					<span>A few words for the admins</span>
					<input
						autoComplete="off"
						className="rn-input"
						maxLength={TRADE_REPORT_NOTE_MAX}
						name="trade-report-note"
						onChange={(event) => setNote(event.target.value)}
						placeholder="Optional"
						type="text"
						value={note}
					/>
				</label>
				<p>The admins can read what was written in this trade.</p>
				<button
					className="rn-btn rn-btn--red"
					data-testid="trade-report-send"
					disabled={busy}
					type="submit"
				>
					Send report
				</button>
			</form>
			<div className="tp-sheet">
				<p>
					A blocked merc cannot send you offers or invites. Open offers between
					you are closed.
				</p>
				<button
					className="rn-btn"
					data-testid="trade-block"
					disabled={busy}
					onClick={block}
					type="button"
				>
					Block {name}
				</button>
			</div>
		</PartySheet>
	);
}

/** What others see of your backpack, and the mercs you blocked. */
export function TradeChoicesSheet({
	board,
	onChanged,
	onClose,
}: {
	board: Pick<TradeBoard, "blocks" | "hidesGoods">;
	/** The board is read again. */
	onChanged: () => void;
	onClose: () => void;
}) {
	// As it was just set, until the board says the same.
	const [hides, setHides] = useState(board.hidesGoods);
	const { busy, run } = useCall();

	async function setPrivate(next: boolean) {
		setHides(next);
		const saved = await run(
			() => hideTradeGoods(next),
			next ? "Your backpack is private" : "Mercs can see your backpack"
		);
		if (saved) {
			onChanged();
		} else {
			setHides(!next);
		}
	}
	async function unblock(player: TradePlayer) {
		if (
			await run(
				() => blockTrader(player.id, false),
				`${player.displayName} can trade with you again`
			)
		) {
			onChanged();
		}
	}

	return (
		<PartySheet className="mm" label="Trading choices" onClose={onClose}>
			<SheetHead label="Trading post" onClose={onClose}>
				Your choices
			</SheetHead>
			<div className="tp-sheet" data-testid="trade-choices">
				<label className="mm-check">
					<input
						checked={hides}
						disabled={busy}
						name="trade-private"
						onChange={(event) => setPrivate(event.currentTarget.checked)}
						type="checkbox"
					/>
					<span>Keep my backpack private</span>
				</label>
				<p>
					Mercs who write you an offer can then ask for bars, and for nothing
					else. You can still offer what you like.
				</p>
				<h3>Blocked mercs</h3>
				{board.blocks.length === 0 ? <p>You blocked nobody.</p> : null}
				{board.blocks.length >= TRADE_BLOCKS_MAX ? (
					<p>This list is full. Unblock somebody to block another merc.</p>
				) : null}
				{board.blocks.length > 0 ? (
					<ul className="tp-mercs">
						{board.blocks.map((player) => (
							<li className="tp-merc" key={player.id}>
								<Face player={player} team="blu" />
								<p>
									<b>{player.displayName}</b>
								</p>
								<button
									aria-label={`Unblock ${player.displayName}`}
									className="rn-btn rn-btn--sm"
									disabled={busy}
									onClick={() => unblock(player)}
									type="button"
								>
									Unblock
								</button>
							</li>
						))}
					</ul>
				) : null}
			</div>
		</PartySheet>
	);
}
