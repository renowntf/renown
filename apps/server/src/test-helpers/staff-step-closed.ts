import { staffNotice } from "../staff-notice";

// Loaded before the API by tools/staff-step-check.ts: its notice is over, so
// staff with nothing set up are refused.
staffNotice.current = {
	closesAt: "2026-01-04T00:00:00.000Z",
	startsAt: "2026-01-01T00:00:00.000Z",
};
