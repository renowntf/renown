"use client";

// The account's time zone (/account): Auto follows the device, or one zone
// picked by hand that holds on every device the merc signs in on. The time it
// is there now shows what the pick does.

import { useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { zoneWords } from "@/lib/time-zone/format";
import { saveTimeZone } from "@/lib/time-zone/save";
import { setAccountTimeZone, useBrowserTimeZone } from "@/lib/time-zone/store";
import { zoneOptions, zonePlace } from "@/lib/time-zone/zones";
import { TfDropdown } from "./portal/tf-dropdown";
import { useNow } from "./portal/use-now";

const AUTO = "auto";
const CLOCK_TICK = 15_000;

async function readZone(): Promise<string | null | undefined> {
	const { data } = await authClient.getSession();
	return data ? (data.user.timeZone ?? null) : undefined;
}

const NOW_THERE: Intl.DateTimeFormatOptions = {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
	weekday: "short",
};

export function TimeZoneSetting({ saved }: { saved: string | null }) {
	const device = useBrowserTimeZone();
	const now = useNow(CLOCK_TICK);
	const [picked, setPicked] = useState(saved);
	const [saving, setSaving] = useState(false);
	// Another tab or device picked one: the session brings it here.
	const [known, setKnown] = useState(saved);
	if (saved !== known && !saving) {
		setKnown(saved);
		setPicked(saved);
	}
	const time = zoneWords(now, NOW_THERE, picked ?? device);

	async function pick(value: string) {
		const before = picked;
		const next = value === AUTO ? null : value;
		setPicked(next);
		setSaving(true);
		const { held, isSaved } = await saveTimeZone(
			(change) => authClient.updateUser(change),
			readZone,
			next
		);
		setSaving(false);
		if (!isSaved) {
			setPicked(held === undefined ? before : held);
			toast.error("Could not save the time zone. Try again in a minute.");
			return;
		}
		setAccountTimeZone(next);
		toast.success("Time zone saved");
	}

	return (
		<>
			<h2>Time zone</h2>
			<TfDropdown
				disabled={saving}
				hideLabel
				label="Time zone"
				onChange={pick}
				options={[
					{ label: `Auto (${zonePlace(device)})`, value: AUTO },
					...zoneOptions(picked),
				]}
				value={picked ?? AUTO}
			/>
			<p className="rn-account__hint" data-testid="time-zone-now">
				{picked === null
					? `Follows this device, where it is ${time}.`
					: `It is ${time} there now.`}
			</p>
		</>
	);
}
