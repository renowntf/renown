"use client";

// Admin's birthday switches: the gift crate, cake and Birthday Boost, and
// TF2's own party (tf_birthday on every server). birthdayConfig in game-data
// fills in the defaults for a config saved before birthdays existed.

import { birthdayConfig } from "@renown/game-data";
import type { ComponentProps } from "react";

import type { AdminCommunityMaps } from "./admin-community-maps";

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
				<label>
					Birthdays
					<select
						onChange={(event) =>
							setConfig((current) => ({
								...current,
								birthdays: {
									...birthdayConfig(current),
									enabled: event.target.value === "on",
								},
							}))
						}
						value={birthdays.enabled ? "on" : "off"}
					>
						<option value="on">On</option>
						<option value="off">Off</option>
					</select>
				</label>
				<label>
					Team Fortress's party
					<select
						onChange={(event) =>
							setConfig((current) => ({
								...current,
								birthdays: {
									...birthdayConfig(current),
									tfParty: event.target.value as "auto" | "off" | "on",
								},
							}))
						}
						value={birthdays.tfParty}
					>
						<option value="auto">23 to 25 August (UTC)</option>
						<option value="on">On now</option>
						<option value="off">Off</option>
					</select>
				</label>
			</div>
			<p className="rn-lede">
				Off stops the gift crate, cake and Birthday Boost. XP friends already
				sent is still paid. The party sets tf_birthday on every server: party
				hats, balloons and confetti.
			</p>
		</section>
	);
}
