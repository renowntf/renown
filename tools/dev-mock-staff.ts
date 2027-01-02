// The admin portal's door in the mock API (see dev-mock-api.ts): who the
// signed-in example merc is to staff, and what waits. EXAMPLE DATA ONLY.
//
//   MOCK_STAFF=admin   an admin: every admin page opens
//   MOCK_STAFF=mod     a mod: the pages a mod may open
//   (not set)          no staff: /admin is the site's not-found page
//
// Only the pages whose routes the mock has show data (dev-mock-applications.ts
// Applications, dev-mock-creators.ts Creators, dev-mock-notifications.ts
// Announcements), and Season, which reads the built-in configuration. Nothing
// saves it.

import {
	type AdminOverview,
	areasOf,
	DEFAULT_ADMIN_CONFIG,
	type StaffMe,
	staffRoleOf,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { mockApplicationsWaiting } from "./dev-mock-applications";
import { mockSubmissionsWaiting } from "./dev-mock-creators";
import { EXAMPLE_MERC } from "./dev-mock-examples";

/** The example merc's staff role, or null. */
export const mockStaffRole = staffRoleOf(process.env.MOCK_STAFF);

export function handleMockStaff(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname } = new URL(request.url);
	const overview = pathname === "/api/renown/admin/overview";
	const config =
		request.method === "GET" && pathname === "/api/renown/admin/config";
	if (!(config || overview || pathname === "/api/renown/admin/me")) {
		return null;
	}
	if (!(signedIn && mockStaffRole)) {
		return refuse("Not staff", 403);
	}
	if (config) {
		return ok({ ...DEFAULT_ADMIN_CONFIG, version: null });
	}
	if (overview) {
		return ok({
			actions: [],
			applications: mockApplicationsWaiting(),
			desk: [],
			mutes: 0,
			passes: [],
			reports: 0,
			roles: [],
			runs: [],
			submissions: mockSubmissionsWaiting(),
		} satisfies AdminOverview);
	}
	return ok({
		areas: [...areasOf(mockStaffRole)],
		id: "example-staff",
		name: EXAMPLE_MERC.displayName,
		role: mockStaffRole,
	} satisfies StaffMe);
}
