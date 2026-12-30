"use client";

// /admin/players/trades?merc=<Steam ID>: the newest trades, or one merc's,
// with what each side gave. An admin takes one back. What mercs reported
// stands above them, the rules and their changes below.

import {
	ADMIN_TRADES_MAX,
	type AdminTrade,
	canReverseTrade,
	parseAdminTrades,
	TRADE_REVERSAL_REASON_MAX,
	type TradeRules,
	type TradeStack,
	tradeStackWords,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";

import { SkelLines } from "@/components/skeleton-bars";
import { useTimeZone } from "@/lib/time-zone/store";

import { adminRead, adminWrite, shortWhen } from "./admin-api";
import { Empty, Facts, Row, Rows } from "./admin-rows";
import { useStaff } from "./admin-staff-context";
import { TradeReports } from "./admin-trade-reports";
import { TradeRulesChanges, TradeRulesForm } from "./admin-trade-rules";
import { LoadFailed, LoadWait, Refused } from "./admin-wait";
import { ListLimit } from "./list-limit";
import { StaffQuestion } from "./staff-sheet";
import { useAdminRead } from "./use-admin-read";

const PATH = "/api/renown/admin/trades";
const STEAM_ID = /^\d{17}$/;
const REASON_MIN = 3;

const KINDS: Readonly<Record<AdminTrade["kind"], string>> = {
	live: "Live trade",
	offer: "Offer",
	reversal: "Taken back",
};
const STATUSES: Readonly<Record<AdminTrade["status"], string>> = {
	accepted: "traded",
	cancelled: "cancelled",
	complete: "traded",
	countered: "answered with another offer",
	declined: "declined",
	expired: "ran out",
	failed: "fell through",
	open: "open",
	settling: "being traded",
	waiting: "invited",
};

async function readRules(): Promise<TradeRules | null> {
	const answer = await adminRead(PATH, parseAdminTrades);
	return "data" in answer ? answer.data.rules : null;
}

function givesWords(gives: readonly TradeStack[]): string {
	return gives.map(tradeStackWords).join(", ") || "nothing";
}

/** How taking it back went, when somebody tried. */
function reversalWords(trade: AdminTrade, zone: string): string | null {
	const { reversal } = trade;
	if (!reversal) {
		return null;
	}
	const who = `${reversal.by}, ${shortWhen(reversal.at, zone)}. Reason: ${reversal.reason}`;
	switch (reversal.state) {
		case "done":
			return `Taken back by ${who}`;
		case "failed":
			return `Not taken back: ${reversal.failure ?? "it did not go through"} Tried by ${who}`;
		default:
			return `Being taken back by ${who}`;
	}
}

/** Taking a trade back asks for the reason first. */
function TakeBack({
	onClose,
	onDone,
	trade,
}: Readonly<{ onClose: () => void; onDone: () => void; trade: AdminTrade }>) {
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	async function takeBack() {
		if (reason.trim().length < REASON_MIN) {
			setProblem("Write a reason first.");
			return;
		}
		setBusy(true);
		const error = await adminWrite(
			`${PATH}/${encodeURIComponent(trade.id)}/reverse`,
			{ reason: reason.trim() }
		);
		setBusy(false);
		if (error) {
			setProblem(error);
			return;
		}
		onDone();
		onClose();
	}
	return (
		<StaffQuestion
			act="Take it back"
			busy={busy}
			look="red"
			onAct={takeBack}
			onClose={onClose}
			title="Take this trade back?"
		>
			<p>
				{trade.a.name} gets back {givesWords(trade.a.gives)}. {trade.b.name}{" "}
				gets back {givesWords(trade.b.gives)}.
			</p>
			<label>
				Reason
				<input
					autoComplete="off"
					className="rn-input"
					maxLength={TRADE_REVERSAL_REASON_MAX}
					name="trade-reason"
					onChange={(event) => setReason(event.target.value)}
					type="text"
					value={reason}
				/>
			</label>
			{problem ? <Refused text={problem} /> : null}
		</StaffQuestion>
	);
}

function TradeRow({
	mayTake,
	onTake,
	trade,
}: Readonly<{
	mayTake: boolean;
	onTake: () => void;
	trade: AdminTrade;
}>) {
	const zone = useTimeZone();
	const back = reversalWords(trade, zone);
	return (
		<Row
			buttons={
				mayTake && canReverseTrade(trade) ? (
					<button
						className="rn-btn rn-btn--sm rn-btn--red"
						data-testid="trade-take-back"
						onClick={onTake}
						type="button"
					>
						Take back
					</button>
				) : null
			}
			testId="admin-trade"
		>
			{[trade.a, trade.b].map((side) => (
				<p className="rn-staff__said" key={side.id}>
					<Link href={`/admin/players?q=${side.id}` as Route}>{side.name}</Link>{" "}
					gives {givesWords(side.gives)}
				</p>
			))}
			<Facts
				facts={[
					KINDS[trade.kind],
					STATUSES[trade.status],
					shortWhen(trade.closedAt ?? trade.createdAt, zone),
				]}
			>
				{trade.oneSided ? (
					<span className="rn-tag rn-tag--gold">One-sided</span>
				) : null}
			</Facts>
			{trade.note ? <p className="rn-staff__note">{trade.note}</p> : null}
			{back ? <p className="rn-staff__note">{back}</p> : null}
		</Row>
	);
}

/** One merc's trades: the Steam ID goes into the address. */
function FindMerc({ merc }: Readonly<{ merc: string }>) {
	const router = useRouter();
	const pathname = usePathname();
	const [typed, setTyped] = useState(merc);
	const [wrong, setWrong] = useState(false);
	function find(event: FormEvent) {
		event.preventDefault();
		const id = typed.trim();
		if (id && !STEAM_ID.test(id)) {
			setWrong(true);
			return;
		}
		setWrong(false);
		router.replace((id ? `${pathname}?merc=${id}` : pathname) as Route, {
			scroll: false,
		});
	}
	return (
		<form className="rn-staff__find" onSubmit={find}>
			<label>
				Steam ID of a merc
				<input
					autoComplete="off"
					className="rn-input"
					inputMode="numeric"
					name="merc"
					onChange={(event) => setTyped(event.target.value)}
					type="text"
					value={typed}
				/>
			</label>
			<button className="rn-btn" type="submit">
				Find
			</button>
			{wrong ? <Refused text="A Steam ID is 17 digits." /> : null}
		</form>
	);
}

export function AdminTradesPage() {
	const asked = useSearchParams().get("merc") ?? "";
	const merc = STEAM_ID.test(asked) ? asked : "";
	const mayChange = useStaff()?.role === "admin";
	const { current, data, failed, reload } = useAdminRead(
		merc ? `${PATH}?merc=${merc}` : PATH,
		parseAdminTrades
	);
	const [taking, setTaking] = useState<AdminTrade | null>(null);
	if (!data) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}
	// Another merc's rows never stand under this merc's heading.
	let trades: ReactNode = null;
	if (current && data.trades.length > 0) {
		trades = (
			<>
				<Rows testId="admin-trades">
					{data.trades.map((trade) => (
						<TradeRow
							key={trade.id}
							mayTake={mayChange}
							onTake={() => setTaking(trade)}
							trade={trade}
						/>
					))}
				</Rows>
				<ListLimit max={ADMIN_TRADES_MAX} shown={data.trades.length} />
			</>
		);
	} else if (current) {
		trades = <Empty>No trades here.</Empty>;
	} else if (!failed) {
		trades = (
			<SkelLines
				height={22}
				label="Loading the trades"
				widths={["100%", "100%", "72%"]}
			/>
		);
	}
	return (
		<>
			<TradeReports />
			<section className="rn-panel admin-section">
				<div className="admin-section__heading">
					<h2>{merc ? "Trades of this merc" : "Newest trades"}</h2>
				</div>
				<FindMerc key={merc} merc={merc} />
				{failed ? <LoadFailed onRetry={reload} /> : null}
				{trades}
			</section>
			<TradeRulesForm
				mayChange={mayChange}
				onSaved={reload}
				path={`${PATH}/rules`}
				read={readRules}
				rules={data.rules}
			/>
			<TradeRulesChanges changes={data.changes} />
			{taking ? (
				<TakeBack
					onClose={() => setTaking(null)}
					onDone={reload}
					trade={taking}
				/>
			) : null}
		</>
	);
}
