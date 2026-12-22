// Times in the reader's own zone, on the admin pages and the account page: one
// start time, read by the same admin in New York and in Tokyo, then with a
// zone picked by hand. A part of staff-step-check.ts, which signs them in.

import type { Phone } from "./phone-browser";

/** 02:30 UTC: still the day before in New York, midday in Tokyo. */
const STARTS = "2027-06-15T02:30:00.000Z";
const IN_NEW_YORK = "14 Jun 2027, 22:30";
const IN_TOKYO = "15 Jun 2027, 11:30";

type Call = (
	method: string,
	path: string,
	body?: object
) => Promise<{ body: Record<string, unknown>; status: number }>;

interface Walk {
	call: Call;
	name: string;
	phone: Phone;
	same: (got: unknown, want: unknown, what: string) => void;
	shot: (what: string) => Promise<void>;
	site: string;
}

export async function walkTimeZones(walk: Walk) {
	const { call, name, phone, same, shot, site } = walk;
	const title = `Example start ${name}`;
	const made = await call("POST", "/api/renown/admin/announcements", {
		audience: "site",
		body: "Example text",
		endsAt: null,
		link: null,
		severity: "info",
		startsAt: STARTS,
		title,
	});
	same(made.status < 300, true, `${name}: an announcement is scheduled`);

	/** The announcement's own row, once it says when it starts. */
	const reads = async (zone: string, when: string) => {
		await phone.zone(zone);
		await phone.open(`${site}/admin/season/announcements`);
		await phone.until(
			`[...document.querySelectorAll('[data-testid="admin-announcements"] li')].some((el) => el.textContent.includes("${title}") && el.textContent.includes("${when}"))`,
			`"${when}" for a browser in ${zone}`
		);
		console.log(`ok    ${name}: ${zone} reads ${when}`);
	};
	await reads("America/New_York", IN_NEW_YORK);
	await shot("5-admin-new-york");
	await reads("Asia/Tokyo", IN_TOKYO);
	await shot("6-admin-tokyo");

	const pick = (timeZone: string | null) =>
		call("POST", "/api/auth/update-user", { timeZone });
	same(
		(await pick("Mars/Olympus")).status,
		400,
		`${name}: a zone that does not exist is refused`
	);
	same((await pick("America/New_York")).status, 200, `${name}: a zone is kept`);
	await phone.open(`${site}/account`);
	const now = `document.querySelector('[data-testid="time-zone-now"]')`;
	await phone.until(
		`${now}?.textContent.includes("there now")`,
		"the picked zone on the account page"
	);
	await phone.read(`${now}.scrollIntoView({ block: "center" })`);
	await shot("7-account-picked");
	// The browser is still in Tokyo: the pick wins.
	await reads("Asia/Tokyo", IN_NEW_YORK);
	same((await pick(null)).status, 200, `${name}: back to Auto`);
	await reads("Asia/Tokyo", IN_TOKYO);
}
