"use client";

// The rows of the Moderation pages (admin-chat.tsx): a report, a mute in
// force and an entry of the chat's log. Every line, name, note and reason in
// them was typed by somebody. Each is put on the page as a text node; none is
// ever used as HTML.

import {
	CHAT_MOD_ACTION_LABELS,
	CHAT_REPORT_REASON_LABELS,
	type ChatModLogEntry,
	type ChatReport,
	type ChatStanding,
} from "@renown/game-data";

import { useTimeZone } from "@/lib/time-zone/store";
import {
	type ChatResult,
	closeChatReport,
	deleteChatLine,
	liftChatMute,
} from "../chat/chat-api";
import { mutedWords, shortWhen } from "./admin-api";
import type { MuteTarget } from "./admin-mute-sheet";
import { Facts, Row } from "./admin-rows";

/** Runs a staff action and says `done` when it worked. */
export type RunChatAction = (
	action: () => Promise<ChatResult<unknown>>,
	done: string
) => void;

export function ReportRow({
	busy,
	onMute,
	report,
	run,
}: {
	busy: boolean;
	onMute: (target: MuteTarget) => void;
	report: ChatReport;
	run: RunChatAction;
}) {
	const zone = useTimeZone();
	const { line, writer } = report;
	const { name, steamId } = line;
	const reasons = report.reasons
		.map((reason) => CHAT_REPORT_REASON_LABELS[reason])
		.join(", ");
	return (
		<Row
			buttons={
				<>
					{report.lineStanding ? (
						<button
							className="rn-btn rn-btn--sm rn-btn--red"
							disabled={busy}
							onClick={() =>
								run(
									() => deleteChatLine(line.id, "Reported"),
									"Line deleted and the report closed."
								)
							}
							type="button"
						>
							Delete line
						</button>
					) : null}
					{steamId && name ? (
						<button
							className="rn-btn rn-btn--sm rn-btn--red"
							onClick={() => onMute({ name, standing: writer, steamId })}
							type="button"
						>
							Mute writer
						</button>
					) : null}
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy}
						onClick={() =>
							run(() => closeChatReport(report.id), "Report closed.")
						}
						type="button"
					>
						Close report
					</button>
				</>
			}
			stacked
			testId="chat-report"
		>
			<p className="rn-staff__said">{`"${line.text}"`}</p>
			<Facts
				facts={[
					name ?? "System",
					steamId,
					shortWhen(line.at, zone),
					`${report.reporters} ${
						report.reporters === 1 ? "report" : "reports"
					}: ${reasons}`,
				]}
			>
				{report.lineStanding ? null : (
					<span className="rn-tag">Line already gone</span>
				)}
				{writer ? (
					<span className="rn-tag rn-tag--red">
						Writer: {mutedWords(writer.until, zone)}
					</span>
				) : null}
			</Facts>
			{report.note ? (
				<p className="rn-staff__note">Note: {report.note}</p>
			) : null}
		</Row>
	);
}

export function MuteRow({
	busy,
	mute,
	run,
}: {
	busy: boolean;
	mute: ChatStanding;
	run: RunChatAction;
}) {
	const zone = useTimeZone();
	return (
		<Row
			buttons={
				<button
					className="rn-btn rn-btn--sm"
					data-testid="chat-lift"
					disabled={busy}
					onClick={() =>
						run(
							() => liftChatMute(mute.steamId, mute.at),
							`${mute.name} can write in chat again.`
						)
					}
					type="button"
				>
					Lift
				</button>
			}
			testId="chat-mute-row"
		>
			<p className="rn-staff__name">{mute.name}</p>
			<Facts
				facts={[
					mute.steamId,
					mutedWords(mute.until, zone),
					`by ${mute.by}, ${shortWhen(mute.at, zone)}`,
				]}
			/>
			<p className="rn-staff__note">Reason: {mute.reason}</p>
		</Row>
	);
}

export function LogRow({ entry }: { entry: ChatModLogEntry }) {
	const zone = useTimeZone();
	return (
		<Row>
			<p className="rn-staff__name">
				{CHAT_MOD_ACTION_LABELS[entry.action]}
				{entry.target ? ` ${entry.target.name}` : ""}
			</p>
			<Facts
				facts={[
					`by ${entry.by.name || "Admin"}`,
					shortWhen(entry.at, zone),
					entry.minutes === null ? null : `for ${entry.minutes} min`,
				]}
			/>
			{entry.reason ? (
				<p className="rn-staff__note">Reason: {entry.reason}</p>
			) : null}
			{entry.line ? (
				<p className="rn-staff__said">{`"${entry.line.text}"`}</p>
			) : null}
		</Row>
	);
}
