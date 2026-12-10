"use client";

// What stands in for the Play button before the servers open. A guest signs
// in to enlist. An enlisted account sees its place on the list and can say
// where it wants a server.

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import {
	ENLIST_REGIONS,
	type Enlistment,
	type EnlistmentState,
	type EnlistRegion,
	recruitNumber,
} from "../enlistment";
import { LinkSteamPanel } from "../link-steam-panel";
import { playSound } from "../sound";
import { steamSignInUrl } from "../steam-sign-in-button";
import { formatNumber } from "./shared";
import { type DropdownOption, TfDropdown } from "./tf-dropdown";

import "../../styles/enlist.css";

const REGION_OPTIONS: DropdownOption<string>[] = ENLIST_REGIONS.map(
	(region) => ({ label: region.label, value: region.id })
);

const NO_REGION: DropdownOption<string> = { label: "No region", value: "" };

/** "128 mercs enlisted", or null while the count is unknown or zero. */
export function recruitsLine(recruits: number | null): string | null {
	if (!recruits || recruits < 1) {
		return null;
	}
	return `${formatNumber(recruits)} merc${recruits === 1 ? "" : "s"} enlisted`;
}

export function EnlistAction({
	authenticated,
	gate,
}: {
	authenticated: boolean;
	gate: EnlistmentState;
}) {
	const count = recruitsLine(gate.recruits);
	// Until the API answers, the button promises nothing either way.
	if (gate.status !== "ready") {
		return (
			<div className="pl-go pl-enlist" data-testid="play-action">
				<button className="rn-btn rn-btn--xl" disabled type="button">
					{gate.status === "error" ? "Enlist" : "Play"}
					{gate.status === "error" ? (
						<small>The list is unreachable</small>
					) : null}
				</button>
			</div>
		);
	}
	if (!authenticated) {
		return (
			<div className="pl-go pl-enlist" data-testid="play-action">
				<button
					className="rn-btn rn-btn--go rn-btn--xl"
					data-testid="enlist-button"
					onClick={() => window.location.assign(steamSignInUrl())}
					type="button"
				>
					Enlist
					<small>Sign in with Steam</small>
				</button>
				{count ? <p>{count}</p> : null}
				<Link className="rn-textlink" href="/login#new">
					Enlist with an email
				</Link>
			</div>
		);
	}
	const me = gate.me;
	if (!me) {
		// Signed in, and the enlisting that follows a sign-in did not go
		// through: the button does it again.
		return (
			<div className="pl-go pl-enlist" data-testid="play-action">
				<button
					className="rn-btn rn-btn--go rn-btn--xl"
					data-testid="enlist-button"
					disabled={gate.saving}
					onClick={async () => {
						if (!(await gate.save({}))) {
							playSound("error");
							toast.error("Could not enlist you. Try again in a minute.");
						}
					}}
					type="button"
				>
					{gate.saving ? "Enlisting" : "Enlist"}
				</button>
			</div>
		);
	}
	return <Enlisted count={count} gate={gate} me={me} />;
}

/** An enlisted account's place on the list, and where it wants a server. */
function Enlisted({
	count,
	gate,
	me,
}: {
	count: string | null;
	gate: EnlistmentState;
	me: Enlistment;
}) {
	// The choice shows at once and is the saved one again when the save ends.
	const [choice, setChoice] = useState<string | null>(null);
	async function chooseRegion(value: string) {
		const region = ENLIST_REGIONS.find((entry) => entry.id === value);
		setChoice(value);
		const saved = await gate.save({
			region: (region?.id ?? null) as EnlistRegion | null,
		});
		setChoice(null);
		if (saved) {
			playSound("item-paper");
			toast.success(region ? `Noted: ${region.label}` : "Region cleared");
		} else {
			playSound("error");
			toast.error("Could not save your region");
		}
	}
	const region = choice ?? me.region ?? "";
	return (
		<div className="pl-go pl-enlist" data-testid="play-action">
			<div className="pl-enlist__card" data-testid="enlisted">
				<span>Recruit</span>
				<b>{recruitNumber(me.number)}</b>
				<span className="rn-stamp">Enlisted</span>
			</div>
			{/* Right under the recruit card, so the ask and its button stand
			    whole above the card's foot on a 900 px window; the region and
			    the links scroll in below it. */}
			{me.steam ? null : <LinkSteamPanel feature="queue" />}
			{count ? <p>{count}</p> : null}
			<TfDropdown
				className="pl-enlist__field"
				disabled={gate.saving}
				emptyLabel="Pick a region"
				label="Where do you play?"
				onChange={(next) => void chooseRegion(next)}
				// "No region" clears a saved choice; with nothing saved it is
				// left out, since the box already says to pick one.
				options={region ? [...REGION_OPTIONS, NO_REGION] : REGION_OPTIONS}
				value={region || null}
			/>
			<Link className="rn-textlink" href="/enlist">
				{me.email ? "Change your notice" : "Email me when it opens"}
			</Link>
			<Link className="rn-textlink" href="/enlist#drive">
				Recruitment drive
			</Link>
		</div>
	);
}
