"use client";

// The two forms of the staff section (admin-staff.tsx): add or change an
// admin, and ban a Steam ID. The API checks every value and who may send it
// again; these forms only save a round trip. The choices are radio keys, not
// drop-downs, so nothing opens over the phone's bottom drawer.

import {
	STAFF_ALL_SERVERS,
	STAFF_BAN_PRESETS,
	STAFF_FLAG_LABELS,
	STAFF_NAME_MAX,
	STAFF_REASON_MAX,
	STAFF_ROLE_PRESETS,
	SERVER_STAFF_ROLES,
	STAFF_STEAM_ID,
	type StaffAdmin,
	type StaffAnswer,
	type ServerStaffRole,
	type StaffServer,
	type StaffViewer,
	staffFlags,
} from "@renown/game-data";
import { type FormEvent, useId, useState } from "react";

import type { ChatResult } from "../chat/chat-api";
import { ChatFormNote } from "../chat/chat-mute-form";
import { banStaffTarget, saveStaffAdmin } from "./staff-api";

const STEAM_ID_HELP = "A Steam ID is 17 digits, like 76561198000000000.";
const FLAG_LETTERS = Object.keys(STAFF_FLAG_LABELS);

interface Option<T extends string> {
	label: string;
	value: T;
	disabled?: boolean;
}

/** The value of a permanent ban. */
const FOREVER = "forever";
const BAN_LENGTHS: Option<string>[] = STAFF_BAN_PRESETS.map((preset) => ({
	label: preset.label,
	value: preset.minutes === null ? FOREVER : String(preset.minutes),
}));

/** One of a few choices, as a row of radio keys. */
function Choice<T extends string>({
	legend,
	onChange,
	options,
	value,
}: {
	legend: string;
	onChange: (next: T) => void;
	options: readonly Option<T>[];
	value: T;
}) {
	const name = useId();
	return (
		<fieldset className="admin-staff__field">
			<legend>{legend}</legend>
			<div className="admin-staff__chips">
				{options.map((option) => (
					<label className="admin-choice" key={option.value}>
						<input
							checked={value === option.value}
							disabled={option.disabled}
							name={name}
							onChange={() => onChange(option.value)}
							type="radio"
						/>
						<span>
							<strong>{option.label}</strong>
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}

/** "Every server", or a tick for each server the API knows. */
function ServerChoice({
	onChange,
	servers,
	value,
}: {
	onChange: (next: string[]) => void;
	servers: readonly StaffServer[];
	value: readonly string[];
}) {
	const every = value.includes(STAFF_ALL_SERVERS);
	return (
		<fieldset className="admin-staff__field">
			<legend>Servers</legend>
			<div className="admin-choice-grid admin-staff__choices">
				<label className="admin-choice">
					<input
						checked={every}
						onChange={(event) =>
							onChange(event.target.checked ? [STAFF_ALL_SERVERS] : [])
						}
						type="checkbox"
					/>
					<span>
						<strong>Every server</strong>
					</span>
				</label>
				{servers.map((server) => (
					<label className="admin-choice" key={server.id}>
						<input
							checked={every || value.includes(server.id)}
							disabled={every}
							onChange={(event) =>
								onChange(
									event.target.checked
										? [...value, server.id]
										: value.filter((id) => id !== server.id)
								)
							}
							type="checkbox"
						/>
						<span>
							<strong>{server.label}</strong>
							<small>{server.id}</small>
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}

export function StaffAdminForm({
	admin,
	onCancel,
	onDone,
	servers,
	you,
}: {
	/** The admin to change, or null to add one. */
	admin: StaffAdmin | null;
	/** Null when the form is the page's own (no admins yet): no Cancel. */
	onCancel: (() => void) | null;
	onDone: (view: StaffAnswer, name: string) => void;
	servers: readonly StaffServer[];
	you: StaffViewer;
}) {
	// Owners and root are an owner's to give (game-data staffMayChange).
	const owner = you.role === "owner";
	const roles: Option<ServerStaffRole>[] = SERVER_STAFF_ROLES.map((entry) => ({
		disabled: entry === "owner" && !owner,
		label: STAFF_ROLE_PRESETS[entry].label,
		value: entry,
	}));
	const [steamId, setSteamId] = useState(admin?.steamId ?? "");
	const [name, setName] = useState(admin?.name ?? "");
	const [role, setRole] = useState<ServerStaffRole>(admin?.role ?? "moderator");
	const [flags, setFlags] = useState(
		admin?.flags ?? STAFF_ROLE_PRESETS.moderator.flags
	);
	const [immunity, setImmunity] = useState(
		String(admin?.immunity ?? STAFF_ROLE_PRESETS.moderator.immunity)
	);
	const [chosen, setChosen] = useState<string[]>(
		admin?.servers ?? [STAFF_ALL_SERVERS]
	);
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);

	function pickRole(next: ServerStaffRole) {
		setRole(next);
		setFlags(STAFF_ROLE_PRESETS[next].flags);
		setImmunity(String(STAFF_ROLE_PRESETS[next].immunity));
	}

	function toggleFlag(letter: string, on: boolean) {
		setFlags((current) =>
			staffFlags(on ? current + letter : current.replace(letter, ""))
		);
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const id = steamId.trim();
		const level = Number(immunity);
		if (!STAFF_STEAM_ID.test(id)) {
			setMessage(STEAM_ID_HELP);
			return;
		}
		if (!name.trim()) {
			setMessage("Give the admin a name, so the log reads well.");
			return;
		}
		if (!flags) {
			setMessage("Tick at least one flag.");
			return;
		}
		if (!Number.isInteger(level) || level < 0 || level > 100) {
			setMessage("Immunity is a whole number from 0 to 100.");
			return;
		}
		if (chosen.length === 0) {
			setMessage("Pick every server or at least one.");
			return;
		}
		setSaving(true);
		const answer = await saveStaffAdmin({
			flags,
			immunity: level,
			name: name.trim(),
			role,
			servers: chosen,
			steamId: id,
		});
		setSaving(false);
		if (answer.ok) {
			onDone(answer.data, name.trim());
		} else {
			setMessage(answer.error);
		}
	}

	return (
		<form
			className="ch-form admin-staff__form"
			data-testid="staff-admin-form"
			onSubmit={submit}
		>
			<div className="admin-staff__pair">
				<label>
					<span>Steam ID</span>
					<input
						disabled={admin !== null}
						inputMode="numeric"
						maxLength={17}
						onChange={(event) => setSteamId(event.target.value)}
						placeholder="76561198000000000"
						type="text"
						value={steamId}
					/>
				</label>
				<label>
					<span>Name</span>
					<input
						maxLength={STAFF_NAME_MAX}
						onChange={(event) => setName(event.target.value)}
						type="text"
						value={name}
					/>
				</label>
			</div>
			<div className="admin-staff__pair">
				<Choice
					legend="Role"
					onChange={pickRole}
					options={roles}
					value={role}
				/>
				<label>
					<span>Immunity (0 to 100)</span>
					<input
						inputMode="numeric"
						max={100}
						min={0}
						onChange={(event) => setImmunity(event.target.value)}
						type="number"
						value={immunity}
					/>
				</label>
			</div>
			<fieldset className="admin-staff__field">
				<legend>Flags: {flags || "none"}</legend>
				<div className="admin-staff__flags">
					{FLAG_LETTERS.map((letter) => (
						<label className="admin-choice" key={letter}>
							<input
								checked={flags.includes(letter)}
								disabled={letter === "z" && !owner}
								onChange={(event) => toggleFlag(letter, event.target.checked)}
								type="checkbox"
							/>
							<span>
								<strong>{letter}</strong>
								<small>{STAFF_FLAG_LABELS[letter]}</small>
							</span>
						</label>
					))}
				</div>
			</fieldset>
			<ServerChoice onChange={setChosen} servers={servers} value={chosen} />
			<div className="ch-form__row">
				<button
					className="rn-btn rn-btn--sm rn-btn--blu"
					disabled={saving}
					type="submit"
				>
					{admin ? "Save changes" : "Add admin"}
				</button>
				{onCancel ? (
					<button
						className="rn-btn rn-btn--sm"
						onClick={onCancel}
						type="button"
					>
						Cancel
					</button>
				) : null}
			</div>
			<ChatFormNote message={message} />
		</form>
	);
}

export function StaffBanForm({
	onCancel,
	onDone,
	servers,
}: {
	onCancel: () => void;
	onDone: (view: StaffAnswer, steamId: string) => void;
	servers: readonly StaffServer[];
}) {
	const [steamId, setSteamId] = useState("");
	const [name, setName] = useState("");
	const [length, setLength] = useState(String(STAFF_BAN_PRESETS[1].minutes));
	const [reason, setReason] = useState("");
	const [chosen, setChosen] = useState<string[]>([STAFF_ALL_SERVERS]);
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const id = steamId.trim();
		if (!STAFF_STEAM_ID.test(id)) {
			setMessage(STEAM_ID_HELP);
			return;
		}
		if (!reason.trim()) {
			setMessage("Say why. The player sees the reason when kicked.");
			return;
		}
		if (chosen.length === 0) {
			setMessage("Pick every server or at least one.");
			return;
		}
		setSaving(true);
		const answer: ChatResult<StaffAnswer> = await banStaffTarget({
			minutes: length === FOREVER ? null : Number(length),
			...(name.trim() ? { name: name.trim() } : {}),
			reason: reason.trim(),
			servers: chosen,
			steamId: id,
		});
		setSaving(false);
		if (answer.ok) {
			onDone(answer.data, id);
		} else {
			setMessage(answer.error);
		}
	}

	return (
		<form
			className="ch-form admin-staff__form"
			data-testid="staff-ban-form"
			onSubmit={submit}
		>
			<div className="admin-staff__pair">
				<label>
					<span>Steam ID</span>
					<input
						inputMode="numeric"
						maxLength={17}
						onChange={(event) => setSteamId(event.target.value)}
						placeholder="76561198000000000"
						type="text"
						value={steamId}
					/>
				</label>
				<label>
					<span>Name (if no account)</span>
					<input
						maxLength={STAFF_NAME_MAX}
						onChange={(event) => setName(event.target.value)}
						type="text"
						value={name}
					/>
				</label>
			</div>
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
			{chosen.includes(STAFF_ALL_SERVERS) ? (
				<p className="admin-chat__note">
					A ban on every server also stops their Renown account signing in until
					it ends.
				</p>
			) : null}
			<div className="ch-form__row">
				<button
					className="rn-btn rn-btn--sm rn-btn--red"
					disabled={saving}
					type="submit"
				>
					Ban
				</button>
				<button className="rn-btn rn-btn--sm" onClick={onCancel} type="button">
					Cancel
				</button>
			</div>
			<ChatFormNote message={message} />
		</form>
	);
}
