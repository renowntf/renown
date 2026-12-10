"use client";

// Admin's birthday switches: the gift crate, cake and Birthday Boost, and
// TF2's own party (tf_birthday on every server). birthdayConfig in game-data
// fills in the defaults for a config saved before birthdays existed.

import { birthdayConfig } from "@renown/game-data";
import type { ComponentProps } from "react";

import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import type { AdminCommunityMaps } from "./admin-community-maps";

const ON_OFF: DropdownOption<"off" | "on">[] = [
	{ label: "On", value: "on" },
	{ label: "Off", value: "off" },
];

const TF_PARTY: DropdownOption<"auto" | "off" | "on">[] = [
	{ label: "23 to 25 August (UTC)", value: "auto" },
	{ label: "On now", value: "on" },
	{ label: "Off", value: "off" },
];

/** The props every admin config section takes. */
type SectionProps = ComponentProps<typeof AdminCommunityMaps>;

export function AdminBirthdays({ config, setConfig }: SectionProps) {
	const birthdays = birthdayConfig(config);
	return (
		<section className="rn-panel admin-section">
			<div className="admin-section__heading">
				<div>
					<p className="rn-eyebrow">Birthdays</p>
					<h2>Gift crates, cake and TF2's party</h2>
				</div>
			</div>
			<div className="admin-number-grid">
				<TfDropdown
					label="Birthdays"
					onChange={(next) =>
						setConfig((current) => ({
							...current,
							birthdays: {
								...birthdayConfig(current),
								enabled: next === "on",
							},
						}))
					}
					options={ON_OFF}
					size="sm"
					value={birthdays.enabled ? "on" : "off"}
				/>
				<TfDropdown
					label="Team Fortress's party"
					onChange={(next) =>
						setConfig((current) => ({
							...current,
							birthdays: {
								...birthdayConfig(current),
								tfParty: next,
							},
						}))
					}
					options={TF_PARTY}
					size="sm"
					value={birthdays.tfParty}
				/>
			</div>
			<p className="rn-lede">
				Off stops the gift crate, cake and Birthday Boost. XP friends already
				sent is still paid. The party sets tf_birthday on every server: party
				hats, balloons and confetti.
			</p>
		</section>
	);
}
