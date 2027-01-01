"use client";

// The ban form of the staff section (admin-staff.tsx): a Steam account, an IP
// address, or an account with its IP. The API checks every value again.

import {
	STAFF_ALL_SERVERS,
	STAFF_BAN_PRESETS,
	STAFF_NAME_MAX,
	STAFF_REASON_MAX,
	STAFF_STEAM_ID,
	type StaffAnswer,
	type StaffBanStanding,
	type StaffServer,
	staffIp,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";
import { ChatFormNote } from "../chat/chat-mute-form";
import { banStandingWords } from "./admin-staff-ban-rows";
import {
	Choice,
	type Option,
	ServerChoice,
	STEAM_ID_HELP,
} from "./admin-staff-forms";
import { banStaffTarget } from "./staff-api";

const IP_HELP = "An IP address has four numbers, like 203.0.113.9.";

/** The value of a permanent ban. */
const FOREVER = "forever";
const BAN_LENGTHS: Option<string>[] = STAFF_BAN_PRESETS.map((preset) => ({
	label: preset.label,
	value: preset.minutes === null ? FOREVER : String(preset.minutes),
}));

type Target = "account" | "both" | "ip";
const TARGETS: readonly Option<Target>[] = [
	{ label: "Account", value: "account" },
	{ label: "IP address", value: "ip" },
	{ label: "Account and IP", value: "both" },
];

/** What the choice does beyond the obvious, under the fields. */
const TARGET_NOTES: Readonly<Record<Target, string | null>> = {
	account: null,
	both: "Leave the IP empty to ban the one they next join from. An IP ban stops everyone on that connection.",
	ip: "An IP ban stops everyone on that connection.",
};

/** What is wrong with the form, or null. */
function problem(
	target: Target,
	form: {
		chosen: readonly string[];
		ip: string;
		reason: string;
		steamId: string;
	}
): string | null {
	if (target !== "ip" && !STAFF_STEAM_ID.test(form.steamId)) {
		return STEAM_ID_HELP;
	}
	const needsIp = target === "ip" || (target === "both" && form.ip !== "");
	if (needsIp && !staffIp(form.ip)) {
		return IP_HELP;
	}
	if (!form.reason) {
		return "Say why. The player sees the reason when kicked.";
	}
	return form.chosen.length === 0 ? "Pick every server or at least one." : null;
}

export function StaffBanForm({
	onCancel,
	onDone,
	onSaving,
	saving,
	servers,
}: {
	onCancel: () => void;
	/** The target is the Steam ID, or the IP of a ban with none. */
	onDone: (view: StaffAnswer, target: string) => void;
	onSaving: (saving: boolean) => void;
	/** The save is on its way: the sheet around the form stays open. */
	saving: boolean;
	servers: readonly StaffServer[];
}) {
	const [target, setTarget] = useState<Target>("account");
	const [steamId, setSteamId] = useState("");
	const [ip, setIp] = useState("");
	const [name, setName] = useState("");
	const [length, setLength] = useState(String(STAFF_BAN_PRESETS[1].minutes));
	const [reason, setReason] = useState("");
	const [chosen, setChosen] = useState<string[]>([STAFF_ALL_SERVERS]);
	const [message, setMessage] = useState("");
	/** The longer or wider ban the API refused to replace. */
	const [stronger, setStronger] = useState<StaffBanStanding | null>(null);
	const zone = useTimeZone();
	const labelOf = (id: string) =>
		servers.find((server) => server.id === id)?.label ?? id;

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const id = steamId.trim();
		const address = ip.trim();
		const wrong = problem(target, {
			chosen,
			ip: address,
			reason: reason.trim(),
			steamId: id,
		});
		if (wrong) {
			setMessage(wrong);
			return;
		}
		onSaving(true);
		const { result: answer, standing } = await banStaffTarget({
			minutes: length === FOREVER ? null : Number(length),
			...(name.trim() ? { name: name.trim() } : {}),
			...(stronger ? { over: stronger.at } : {}),
			reason: reason.trim(),
			servers: chosen,
			...(target === "ip" ? {} : { steamId: id }),
			...(target !== "account" && address ? { ip: address } : {}),
			...(target === "both" ? { withIp: true } : {}),
		});
		onSaving(false);
		if (answer.ok) {
			onDone(answer.data, target === "ip" ? address : id);
		} else {
			setStronger(standing);
			setMessage(
				standing
					? `${answer.error} ${banStandingWords(standing, labelOf, zone)}`
					: answer.error
			);
		}
	}

	const note = TARGET_NOTES[target];
	return (
		<form
			className="ch-form admin-staff__form"
			data-testid="staff-ban-form"
			onSubmit={submit}
		>
			<Choice
				legend="Ban"
				onChange={(next) => {
					setTarget(next);
					setStronger(null);
					setMessage("");
				}}
				options={TARGETS}
				value={target}
			/>
			<div className="admin-staff__pair">
				{target === "ip" ? null : (
					<label>
						<span>Steam ID</span>
						<input
							inputMode="numeric"
							maxLength={17}
							onChange={(event) => {
								setSteamId(event.target.value);
								setStronger(null);
							}}
							placeholder="76561198000000000"
							type="text"
							value={steamId}
						/>
					</label>
				)}
				{target === "account" ? null : (
					<label>
						<span>
							{target === "ip" ? "IP address" : "IP address (if known)"}
						</span>
						<input
							autoComplete="off"
							maxLength={15}
							onChange={(event) => {
								setIp(event.target.value);
								setStronger(null);
							}}
							placeholder="203.0.113.9"
							type="text"
							value={ip}
						/>
					</label>
				)}
				<label>
					<span>
						{target === "ip" ? "Name (optional)" : "Name (if no account)"}
					</span>
					<input
						maxLength={STAFF_NAME_MAX}
						onChange={(event) => setName(event.target.value)}
						type="text"
						value={name}
					/>
				</label>
			</div>
			{note ? <p className="admin-chat__note">{note}</p> : null}
			<label>
				<span>Reason (the player sees it)</span>
				<input
					maxLength={STAFF_REASON_MAX}
					onChange={(event) => setReason(event.target.value)}
					type="text"
					value={reason}
				/>
			</label>
			<Choice
				legend="How long"
				onChange={setLength}
				options={BAN_LENGTHS}
				value={length}
			/>
			<ServerChoice onChange={setChosen} servers={servers} value={chosen} />
			{target !== "ip" && chosen.includes(STAFF_ALL_SERVERS) ? (
				<p className="admin-chat__note">
					A ban on every server also signs their Renown account out and stops it
					signing in until it ends.
				</p>
			) : null}
			<div className="ch-form__row">
				<button
					className="rn-btn rn-btn--sm rn-btn--red"
					disabled={saving}
					type="submit"
				>
					{stronger ? "Replace it" : "Ban"}
				</button>
				<button
					className="rn-btn rn-btn--sm"
					disabled={saving}
					onClick={onCancel}
					type="button"
				>
					Cancel
				</button>
			</div>
			<ChatFormNote message={message} />
		</form>
	);
}
