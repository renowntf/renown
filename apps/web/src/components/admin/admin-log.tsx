"use client";

// /admin/moderation/log: what staff did, newest first. The chat's own log
// (mutes, bans, lines deleted, reports closed), the role changes of the Team
// page, the timed runs staff marked and the Renown Passes they gave stand in
// one list.

import type {
	ChatModLogEntry,
	StaffAction,
	TeamLogEntry,
} from "@renown/game-data";

import { useTimeZone } from "@/lib/time-zone/store";
import { shortWhen } from "./admin-api";
import { LogRow } from "./admin-chat-rows";
import { useDesk } from "./admin-desk";
import { Empty, Facts, Row, Rows } from "./admin-rows";
import { LoadFailed, LoadWait } from "./admin-wait";
import { useChatMod } from "./use-chat-mod";

type LogItem =
	| { at: string; chat: ChatModLogEntry }
	| { at: string; role: TeamLogEntry }
	| { at: string; run: StaffAction };

/** The logs in one list, the newest first. */
export function mergeLog(
	chat: readonly ChatModLogEntry[],
	roles: readonly TeamLogEntry[],
	runs: readonly StaffAction[] = []
): LogItem[] {
	return [
		...chat.map((entry) => ({ at: entry.at, chat: entry })),
		...roles.map((entry) => ({ at: entry.at, role: entry })),
		...runs.map((entry) => ({ at: entry.at, run: entry })),
	].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** "Ada made Ben a mod", "Ada took back mod from Ben", "Ada reset Ben's
 * two-step sign-in". */
export function roleWords(entry: TeamLogEntry): string {
	const by = entry.by.name || "Admin";
	const target = entry.target.name || "an account";
	if (entry.action === "reset_two_step") {
		return `${by} reset two-step sign-in for ${target}`;
	}
	return entry.action === "grant_mod"
		? `${by} made ${target} a mod`
		: `${by} took back mod from ${target}`;
}

export function RoleRow({ entry }: Readonly<{ entry: TeamLogEntry }>) {
	const zone = useTimeZone();
	return (
		<Row>
			<p className="rn-staff__name">{roleWords(entry)}</p>
			<Facts facts={[shortWhen(entry.at, zone), entry.reason ?? null]} />
		</Row>
	);
}

/** "Ada: Marked a run invalid, Decoy" or "Ada: Gave a Renown Pass for 30
 * days, Ben", with the reason. */
function RunMarkRow({ entry }: Readonly<{ entry: StaffAction }>) {
	const zone = useTimeZone();
	return (
		<Row>
			<p className="rn-staff__name">
				{entry.by}: {entry.label}
				{entry.target ? `, ${entry.target}` : ""}
			</p>
			<Facts facts={[shortWhen(entry.at, zone), entry.reason ?? null]} />
		</Row>
	);
}

/** One line of the log, from whichever list it came. */
function LogLine({ item }: Readonly<{ item: LogItem }>) {
	if ("chat" in item) {
		return <LogRow entry={item.chat} />;
	}
	return "run" in item ? (
		<RunMarkRow entry={item.run} />
	) : (
		<RoleRow entry={item.role} />
	);
}

function lineKey(item: LogItem): string {
	if ("chat" in item) {
		return `chat-${item.chat.id}`;
	}
	return "run" in item ? `run-${item.run.id}` : `role-${item.role.id}`;
}

export function AdminStaffLog() {
	const { failed, reload, view } = useChatMod();
	const desk = useDesk();
	const { overview } = desk;
	if (!(view && overview)) {
		return failed || desk.failed ? (
			<LoadFailed
				onRetry={() => {
					reload();
					desk.refresh();
				}}
			/>
		) : (
			<LoadWait />
		);
	}
	const items = mergeLog(view.log, overview.roles, [
		...overview.runs,
		...overview.passes,
	]);
	return (
		<section className="rn-panel admin-section" data-testid="admin-log">
			<div className="admin-section__heading">
				<div>
					<h2>What staff did</h2>
				</div>
			</div>
			{items.length === 0 ? (
				<Empty>Nothing yet.</Empty>
			) : (
				<Rows>
					{items.map((item) => (
						<LogLine item={item} key={lineKey(item)} />
					))}
				</Rows>
			)}
		</section>
	);
}
