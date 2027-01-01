// A ban over one in force (staff.ts): a ban that ends sooner, or covers fewer
// servers, than the one on that Steam ID or IP is refused with a 409 and that
// one, until the request names it in `over`. Like the chat's mutes
// (chat-moderation.ts).

import { playerNameText } from "./chat";
import { isRecord } from "./lib/numbers";
import type { StaffBan } from "./staff";

/** The ban in force, as the refusal shows it. */
export type StaffBanStanding = Pick<
	StaffBan,
	"at" | "by" | "expiresAt" | "reason" | "servers"
>;

/** The ban in force of a refused request, or null when it names none. */
export function parseBanRefusal(value: unknown): StaffBanStanding | null {
	const standing = isRecord(value) ? value.standing : null;
	if (
		!(
			isRecord(standing) &&
			typeof standing.at === "string" &&
			Array.isArray(standing.servers)
		) ||
		(standing.expiresAt !== null && typeof standing.expiresAt !== "string")
	) {
		return null;
	}
	return {
		at: standing.at,
		by: playerNameText(standing.by) ?? "",
		expiresAt: standing.expiresAt,
		reason: typeof standing.reason === "string" ? standing.reason : "",
		servers: standing.servers.filter((id) => typeof id === "string"),
	};
}
