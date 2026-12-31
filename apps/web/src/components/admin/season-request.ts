// The season's calls to the API: the read, and the save of the whole
// configuration. Each save has an id of its own in its address. When its
// answer gets lost, the page reads the season again with that id, and the API
// says if what is stored now is that save (apps/server config-log.ts). The
// values cannot tell: the API fills some in when it reads them back, and
// somebody else may have saved at the same moment.

import type { RenownAdminConfig } from "@renown/game-data";

import { steppedFetch } from "@/lib/second-step";

import { adminUrl } from "./admin-api";
import { type SaveAnswer, saveForSure } from "./lost-answer";
import type { VersionedConfig } from "./season-changes";

const CONFIG_PATH = "/api/renown/admin/config";

function isConfig(value: unknown): value is VersionedConfig {
	const config = value as Partial<RenownAdminConfig> | null;
	return (
		typeof config === "object" &&
		config !== null &&
		Array.isArray(config.enabledMapIds) &&
		Array.isArray(config.enabledMissionIds) &&
		typeof config.operation === "object"
	);
}

/** The season as it is stored now, or null when it did not come. */
export async function readConfig(
	signal?: AbortSignal,
	path = CONFIG_PATH
): Promise<VersionedConfig | null> {
	try {
		const response = await fetch(adminUrl(path), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
		const body: unknown = response.ok ? await response.json() : null;
		return isConfig(body) ? body : null;
	} catch {
		return null;
	}
}

export function writeConfig(
	config: VersionedConfig,
	sleep?: (ms: number) => Promise<void>
): Promise<SaveAnswer<VersionedConfig>> {
	const path = `${CONFIG_PATH}?save=${crypto.randomUUID()}`;
	return saveForSure({
		// An API that does not know the id says nothing, and that is no yes.
		landed: (now) => now.saved === true,
		parse: (body) => (isConfig(body) ? body : null),
		read: () => readConfig(undefined, path),
		refused: "The server refused the save.",
		send: () =>
			steppedFetch(adminUrl(path), {
				body: JSON.stringify(config),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "POST",
			}),
		sleep,
	});
}
