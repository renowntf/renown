import { STAFF_STEP_NOTICE, type StaffStepNotice } from "@renown/game-data";

// The two-step sign-in notice in force (game-data second-step.ts). Kept in
// one place so the route tests can run with none, or with their own dates.
export const staffNotice: { current: StaffStepNotice | null } = {
	current: STAFF_STEP_NOTICE,
};
