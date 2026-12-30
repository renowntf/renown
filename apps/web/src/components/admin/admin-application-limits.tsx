"use client";

// /admin/applications/limits: what each role asks for before a merc can
// apply. An admin changes them; a mod reads them. They count from the next
// time a merc opens the apply page.

import {
	APPLICATION_LIMIT_FIELDS,
	APPLICATION_ROLE_INFO,
	APPLICATION_ROLES,
	type ApplicationLimits,
	type ApplicationRole,
	parseApplicationLimits,
	parseApplicationLimitsAnswer,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";

import { adminRead, adminWrite, shortWhen } from "./admin-api";
import { useStaff } from "./admin-staff-context";
import { LoadFailed, LoadWait } from "./admin-wait";
import { saveFrom } from "./save-from";
import { useAdminRead } from "./use-admin-read";

import "../../styles/admin/limits.css";

const PATH = "/api/renown/admin/applications/limits";

type Numbers = Record<(typeof APPLICATION_LIMIT_FIELDS)[number]["key"], string>;

function numbersOf(limits: ApplicationLimits): Numbers {
	return Object.fromEntries(
		APPLICATION_LIMIT_FIELDS.map(({ key }) => [key, String(limits[key])])
	) as Numbers;
}

/** What the role asks for now, or null when that could not be read. */
async function readLimits(
	role: ApplicationRole
): Promise<ApplicationLimits | null> {
	const answer = await adminRead(PATH, parseApplicationLimitsAnswer);
	return "data" in answer ? answer.data.limits[role] : null;
}

function RoleLimits({
	limits,
	mayChange,
	onSaved,
	role,
}: Readonly<{
	limits: ApplicationLimits;
	mayChange: boolean;
	onSaved: () => void;
	role: ApplicationRole;
}>) {
	const { label } = APPLICATION_ROLE_INFO[role];
	const [from, setFrom] = useState(limits);
	const [numbers, setNumbers] = useState(() => numbersOf(limits));
	const [open, setOpen] = useState(limits.open);
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const next = parseApplicationLimits({
			...Object.fromEntries(
				APPLICATION_LIMIT_FIELDS.map(({ key }) => [
					key,
					numbers[key].trim() ? Number(numbers[key]) : Number.NaN,
				])
			),
			open,
		});
		if (!next) {
			setMessage("Every field needs a whole number in its range.");
			return;
		}
		setSaving(true);
		const saved = await saveFrom({
			from,
			read: () => readLimits(role),
			save: () => adminWrite(PATH, { from, limits: next, role }),
			to: next,
		});
		setSaving(false);
		setMessage(saved.error ?? "Saved.");
		if (saved.from !== from) {
			setFrom(saved.from);
			setNumbers(numbersOf(saved.from));
			setOpen(saved.from.open);
			onSaved();
		}
	};
	return (
		<section
			aria-labelledby={`limits-${role}`}
			className="rn-panel admin-section"
			data-testid={`limits-${role}`}
		>
			<div className="admin-section__heading">
				<h2 id={`limits-${role}`}>{label}</h2>
			</div>
			<form noValidate onSubmit={submit}>
				<fieldset className="admin-limits" disabled={!mayChange || saving}>
					<legend className="sr-only">{label} limits</legend>
					<label className="admin-choice">
						<input
							checked={open}
							onChange={(event) => setOpen(event.target.checked)}
							type="checkbox"
						/>
						<span>
							<strong>Takes applications</strong>
						</span>
					</label>
					<div className="admin-number-grid">
						{APPLICATION_LIMIT_FIELDS.map((field) => (
							<label key={field.key}>
								{field.label}
								<input
									max={field.max}
									min={0}
									onChange={(event) =>
										setNumbers({ ...numbers, [field.key]: event.target.value })
									}
									step={1}
									type="number"
									value={numbers[field.key]}
								/>
							</label>
						))}
					</div>
				</fieldset>
				{message ? (
					<p aria-live="polite" className="rn-staff__message" role="status">
						{message}
					</p>
				) : null}
				{mayChange ? (
					<button
						className="rn-btn rn-btn--blu"
						disabled={saving}
						type="submit"
					>
						Save {label.toLowerCase()} limits
					</button>
				) : null}
			</form>
		</section>
	);
}

export function AdminApplicationLimitsPage() {
	const mayChange = useStaff()?.role === "admin";
	const zone = useTimeZone();
	const { data, failed, reload } = useAdminRead(
		PATH,
		parseApplicationLimitsAnswer
	);
	if (!data) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}
	return (
		<>
			{APPLICATION_ROLES.map((role) => (
				<RoleLimits
					key={role}
					limits={data.limits[role]}
					mayChange={mayChange}
					onSaved={reload}
					role={role}
				/>
			))}
			<p className="admin-section__note">
				0 switches a need off.
				{mayChange ? null : " Only an admin changes these."}
				{data.changed
					? ` Last changed by ${data.changed.by}, ${shortWhen(data.changed.at, zone)}.`
					: null}
			</p>
		</>
	);
}
