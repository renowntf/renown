// The play gate and the enlistment list of the mock API (see dev-mock-api.ts).
// Example data only, kept in memory until the mock stops.
//
//   MOCK_PLAY=open        everyone may play (the default is closed, the way
//                         production starts: sign-ups only)
//   MOCK_RECRUITS=127     how many example accounts are on the list already

const REGIONS = ["na", "sa", "eu", "mea", "asia", "oce"];

type MockEnlistment = {
	email: string | null;
	enlistedAt: string;
	number: number;
	region: string | null;
	steam: boolean;
};

export const mockPlayOpen = process.env.MOCK_PLAY === "open";

let recruits = Number(process.env.MOCK_RECRUITS ?? 127);
const enlisted = new Map<string, MockEnlistment>();

function answer(userId: string | null) {
	return {
		me: (userId && enlisted.get(userId)) || null,
		open: mockPlayOpen,
		recruits,
	};
}

// The recruitment drive of each example account: a 5-day streak, two
// friends brought in (one with Steam), and the orders the form already did.
type MockDrive = {
	checkIns: { best: number; streak: number; today: boolean; total: number };
	done: string[];
	referrals: { code: string; enlisted: number; steam: number };
};
const drives = new Map<string, MockDrive>();

async function handleMockDrive(
	request: Request,
	userId: string | null
): Promise<{ body: unknown; status: number }> {
	const me = userId ? enlisted.get(userId) : undefined;
	if (!(userId && me)) {
		return { body: { error: "Enlist first" }, status: 404 };
	}
	let drive = drives.get(userId);
	if (!drive) {
		drive = {
			checkIns: { best: 5, streak: 5, today: false, total: 9 },
			done: ["enlist", ...(me.steam ? ["steam"] : [])],
			referrals: {
				code: `R${String(me.number).padStart(4, "0")}`,
				enlisted: 2,
				steam: 1,
			},
		};
		drives.set(userId, drive);
	}
	// Orders the enlistment form fills keep in step with it.
	for (const [id, on] of [
		["region", Boolean(me.region)],
		["notice", Boolean(me.email)],
	] as const) {
		if (on && !drive.done.includes(id)) {
			drive.done.push(id);
		}
	}
	if (request.method === "POST") {
		const body = (await request.json().catch(() => null)) as {
			action?: unknown;
		} | null;
		const action = body?.action;
		if (action === "check-in") {
			if (!drive.checkIns.today) {
				drive.checkIns.today = true;
				drive.checkIns.streak += 1;
				drive.checkIns.total += 1;
				drive.checkIns.best = Math.max(
					drive.checkIns.best,
					drive.checkIns.streak
				);
			}
		} else if (action === "call-up" || action === "season-update") {
			if (!drive.done.includes(action)) {
				drive.done.push(action);
			}
		} else {
			return { body: { error: "Unknown action" }, status: 400 };
		}
	}
	return { body: drive, status: 200 };
}

/** Answers an enlistment request, or null when the path is another one. */
export async function handleMockEnlistment(
	request: Request,
	userId: string | null
): Promise<{ body: unknown; status: number } | null> {
	const { pathname } = new URL(request.url);
	if (pathname === "/api/renown/enlistment/drive") {
		return handleMockDrive(request, userId);
	}
	if (pathname !== "/api/renown/enlistment") {
		return null;
	}
	if (request.method === "GET") {
		return { body: answer(userId), status: 200 };
	}
	if (!userId) {
		return { body: { error: "Authentication required" }, status: 401 };
	}
	const changes = (await request.json().catch(() => null)) as {
		email?: unknown;
		region?: unknown;
	} | null;
	const emailOk =
		changes?.email === undefined ||
		changes.email === null ||
		(typeof changes.email === "string" &&
			/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(changes.email));
	const regionOk =
		changes?.region === undefined ||
		changes.region === null ||
		REGIONS.includes(changes.region as string);
	if (!(changes && emailOk && regionOk)) {
		return { body: { error: "Invalid enlistment" }, status: 400 };
	}
	let mine = enlisted.get(userId);
	if (!mine) {
		recruits += 1;
		mine = {
			email: null,
			enlistedAt: new Date().toISOString(),
			number: recruits,
			region: null,
			steam: true,
		};
	}
	enlisted.set(userId, {
		...mine,
		email:
			changes.email === undefined
				? mine.email
				: ((changes.email as string | null)?.toLowerCase() ?? null),
		region:
			changes.region === undefined
				? mine.region
				: (changes.region as string | null),
	});
	return { body: answer(userId), status: 200 };
}
