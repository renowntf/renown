"use client";

// /admin/moderation/log: what staff did, newest first. The chat's own log
// (mutes, bans, lines deleted, reports closed) and the role changes of the
// Team page stand in one list.

import type { ChatModLogEntry, TeamLogEntry } from "@renown/game-data";

import { useTimeZone } from "@/lib/time-zone/store";
import { shortWhen } from "./admin-api";
import { LogRow } from "./admin-chat-rows";
import { useDesk } from "./admin-desk";
import { Empty, Facts, Row, Rows } from "./admin-rows";
import { LoadFailed, LoadWait } from "./admin-wait";
import { useChatMod } from "./use-chat-mod";

type LogItem =
	| { at: string; chat: ChatModLogEntry }
	| { at: string; role: TeamLogEntry };

/** Both logs in one list, the newest first. */
export function mergeLog(
	chat: readonly ChatModLogEntry[],
	roles: readonly TeamLogEntry[]
): LogItem[] {
	return [
		...chat.map((entry) => ({ at: entry.at, chat: entry })),
		...roles.map((entry) => ({ at: entry.at, role: entry })),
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
	const items = mergeLog(view.log, overview.roles);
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
					{items.map((item) =>
						"chat" in item ? (
							<LogRow entry={item.chat} key={`chat-${item.chat.id}`} />
						) : (
							<RoleRow entry={item.role} key={`role-${item.role.id}`} />
						)
					)}
				</Rows>
			)}
		</section>
	);
}
