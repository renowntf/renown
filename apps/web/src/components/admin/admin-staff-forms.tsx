"use client";

// The admin form of the staff section (admin-staff.tsx) and the fields it
// shares with the ban form (admin-staff-ban-form.tsx). The API checks every
// value and who may send it again; the forms only save a round trip. The choices are radio keys, not
// drop-downs, so nothing opens over the phone's bottom drawer.

import {
	STAFF_ALL_SERVERS,
	STAFF_FLAG_LABELS,
	STAFF_NAME_MAX,
	STAFF_ROLE_PRESETS,
	SERVER_STAFF_ROLES,
	STAFF_STEAM_ID,
	type StaffAdmin,
	type StaffAnswer,
	type ServerStaffRole,
	type StaffServer,
	type StaffViewer,
	staffFlags,
	staffMayChange,
} from "@renown/game-data";
import { type FormEvent, useId, useState } from "react";

import { ChatFormNote } from "../chat/chat-mute-form";
import { addStaffAdmin, changeStaffAdmin } from "./staff-add";
import { readStaff, saveStaffAdmin } from "./staff-api";

export const STEAM_ID_HELP = "A Steam ID is 17 digits, like 76561198000000000.";
const FLAG_LETTERS = Object.keys(STAFF_FLAG_LABELS);

export interface Option<T extends string> {
	label: string;
	value: T;
	disabled?: boolean;
}

/** One of a few choices, as a row of radio keys. */
export function Choice<T extends string>({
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
export function ServerChoice({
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

/** What the Immunity box says, or null when it is no level. An empty one is
 * none: not 0. */
export function immunityLevel(typed: string): number | null {
	const level = typed.trim() ? Number(typed) : Number.NaN;
	return Number.isInteger(level) && level >= 0 && level <= 100 ? level : null;
}

export function StaffAdminForm({
	admin,
	note = "",
	onCancel,
	onDone,
	onListed,
	onSaving,
	saving,
	servers,
	you,
}: {
	/** The admin to change, or null to add one. */
	admin: StaffAdmin | null;
	/** Said under the form when it opens. */
	note?: string;
	/** Null when the form is the page's own (no admins yet): no Cancel. */
	onCancel: (() => void) | null;
	onDone: (view: StaffAnswer, name: string) => void;
	/** The admin to add is on the list already, or `note` says what another
	 * admin did to the entry: nothing was saved. */
	onListed: (view: StaffAnswer, admin: StaffAdmin, note?: string) => void;
	onSaving: (saving: boolean) => void;
	/** The save is on its way: the sheet around the form stays open. */
	saving: boolean;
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
	const [message, setMessage] = useState(note);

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
		const level = immunityLevel(immunity);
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
		if (level === null) {
			setMessage("Immunity is a whole number from 0 to 100.");
			return;
		}
		if (chosen.length === 0) {
			setMessage("Pick every server or at least one.");
			return;
		}
		onSaving(true);
		const request = {
			flags,
			immunity: level,
			name: name.trim(),
			role,
			servers: chosen,
			steamId: id,
		};
		const calls = { read: readStaff, save: saveStaffAdmin };
		// A site admin without an entry of their own has no `updatedAt`.
		const saved = await (admin?.updatedAt
			? changeStaffAdmin(request, admin.updatedAt, calls)
			: addStaffAdmin(request, calls));
		onSaving(false);
		if (saved.status === "refused") {
			setMessage(saved.error);
		} else if (saved.status === "saved") {
			onDone(saved.view, request.name);
		} else if (staffMayChange(you, saved.admin)) {
			onListed(saved.view, saved.admin, saved.note);
		} else {
			setMessage(
				`${saved.admin.name} is on the list already. Only an owner can change them.`
			);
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
						disabled={saving}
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
