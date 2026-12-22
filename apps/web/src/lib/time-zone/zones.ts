// The time zones to pick from, by name: "Asia/Singapore" is Singapore under
// Asia, "America/Indiana/Knox" is Knox, Indiana under America.

export interface ZoneOption {
	group?: string;
	label: string;
	value: string;
}

/** A zone's place for people: "Singapore", "Knox, Indiana", "UTC". */
export function zonePlace(zone: string): string {
	const [region, ...places] = zone.replaceAll("_", " ").split("/");
	return places.length > 0 ? places.reverse().join(", ") : (region ?? zone);
}

/** Every zone this browser can show, UTC first, then by region and place.
 * `saved` is always among them, also when the browser lists it by a newer
 * name. */
export function zoneOptions(saved: string | null): ZoneOption[] {
	const zones = new Set(Intl.supportedValuesOf("timeZone"));
	if (saved !== null) {
		zones.add(saved);
	}
	zones.delete("UTC");
	const options = [...zones].map((zone) => ({
		group: zone.split("/")[0] ?? zone,
		label: zonePlace(zone),
		value: zone,
	}));
	options.sort(
		(a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label)
	);
	return [{ label: "UTC", value: "UTC" }, ...options];
}
