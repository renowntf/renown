"use client";

// The bans of the staff section (admin-staff.tsx): an account, with the IP
// banned with it, and an IP on its own. A ban StAC made says so, with what it
// saw and the demo it named.

import {
	type StaffBan,
	type StaffBanSource,
	type StaffBanStanding,
	type StaffIpBan,
	type StaffViewer,
	staffMay,
	staffServersWords,
} from "@renown/game-data";
import type { ReactNode } from "react";

import { useTimeZone } from "@/lib/time-zone/store";
import { shortWhen } from "./admin-api";
import type { RunStaffAction } from "./admin-staff-rows";
import { liftStaffBan, liftStaffIpBan } from "./staff-api";

const BAN_SOURCES: Readonly<Record<StaffBanSource, string>> = {
	game: "in game",
	site: "on the site account",
	stac: "on its own",
	web: "on this page",
};

function banLength(expiresAt: string | null, now: number): string {
	if (expiresAt === null) {
		return "Permanent";
	}
	const minutes = Math.max(
		1,
		Math.ceil((Date.parse(expiresAt) - now) / 60_000)
	);
	if (minutes < 60) {
		return `${minutes} min left`;
	}
	const hours = Math.ceil(minutes / 60);
	return hours < 48 ? `${hours} h left` : `${Math.ceil(hours / 24)} days left`;
}

/** The ban in force that a new one would make weaker, in words. */
export function banStandingWords(
	{ by, expiresAt, reason, servers }: StaffBanStanding,
	labelOf: (id: string) => string,
	zone: string
): string {
	const length =
		expiresAt === null ? "Permanent" : `Until ${shortWhen(expiresAt, zone)}`;
	return `In force now: ${length}. ${staffServersWords(servers, labelOf)}. By ${by}. Reason: ${reason}`;
}

/** When the ban on show was made. A ban on the site account does not say. */
const madeAt = (ban: StaffBan | StaffIpBan) =>
	ban.source === "site" ? undefined : ban.at;

interface RowProps<Ban> {
	ban: Ban;
	busy: boolean;
	labelOf: (id: string) => string;
	now: number;
	run: RunStaffAction;
	you: StaffViewer;
}

function BanFacts({
	ban,
	busy,
	children,
	labelOf,
	now,
	onLift,
	title,
	you,
}: Omit<RowProps<StaffBan | StaffIpBan>, "run"> & {
	children?: ReactNode;
	/** Runs the lift. */
	onLift: () => void;
	title: string;
}) {
	const zone = useTimeZone();
	return (
		<li className="admin-chat__row" data-testid="staff-ban">
			<p className="admin-chat__meta">
				<b>{title}</b>
				{ban.source === "stac" ? (
					<span className="rn-tag rn-tag--red">StAC</span>
				) : null}
				{children}
				<span>{banLength(ban.expiresAt, now)}</span>
				<span>{staffServersWords(ban.servers, labelOf)}</span>
			</p>
			<p className="admin-chat__note">
				Reason: {ban.reason}. By {ban.by} {BAN_SOURCES[ban.source]},{" "}
				{shortWhen(ban.at, zone)}.
			</p>
			{ban.detection || ban.demo ? (
				<p className="admin-chat__note admin-staff__seen">
					{ban.detection ? `StAC saw: ${ban.detection}. ` : ""}
					{ban.demo ? `Demo: ${ban.demo}` : ""}
				</p>
			) : null}
			{staffMay(you, "unban") ? (
				<div className="ch-form__row">
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy}
						onClick={onLift}
						type="button"
					>
						Lift ban
					</button>
				</div>
			) : null}
		</li>
	);
}

export function BanRow({
	ban,
	ips,
	run,
	...rest
}: RowProps<StaffBan> & {
	/** The IPs banned with the account. */
	ips: readonly string[];
}) {
	return (
		<BanFacts
			{...rest}
			ban={ban}
			onLift={() =>
				run(
					() => liftStaffBan(ban.steamId, madeAt(ban)),
					`${ban.name} is unbanned.`
				)
			}
			title={ban.name}
		>
			<span>{ban.steamId}</span>
			{ips.length > 0 ? <span>IP {ips.join(", ")}</span> : null}
			{ban.waitsForIp ? <span>IP added when they next join</span> : null}
		</BanFacts>
	);
}

export function IpBanRow({ ban, run, ...rest }: RowProps<StaffIpBan>) {
	return (
		<BanFacts
			{...rest}
			ban={ban}
			onLift={() =>
				run(() => liftStaffIpBan(ban.id, madeAt(ban)), `${ban.ip} is unbanned.`)
			}
			title={ban.name || ban.ip}
		>
			<span>{ban.name ? `IP ${ban.ip}` : "IP address"}</span>
		</BanFacts>
	);
}
