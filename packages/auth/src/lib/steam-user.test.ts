import { afterEach, beforeEach, expect, mock, test } from "bun:test";

mock.module("@renown/db", () => ({ client: {} }));
mock.module("@renown/env/server", () => ({
	env: {
		BETTER_AUTH_URL: "http://renown.test",
		RENOWN_WEB_URL: "http://web.test",
		STEAM_API_KEY: undefined,
	},
}));

const { isDuplicateKey, registerSteamPlayer, steamStandInEmail } = await import(
	"./steam-user"
);
const { setAccountDataHandler } = await import("./account-join");
type SteamAccounts = import("./steam-user").SteamAccounts;

// A merc's first join makes their account from two places at once. These
// accounts keep the live database's unique indexes (one account per Steam ID,
// one user per address), so the tests see what the database would refuse.

const STEAM_ID = "76561198000000042";

type StoredUser = {
	createdAt: Date;
	email: string;
	emailVerified: boolean;
	id: string;
	name: string;
	updatedAt: Date;
};
type StoredAccount = { accountId: string; providerId: string; userId: string };

function duplicateKey(): Error {
	return Object.assign(new Error("E11000 duplicate key error"), {
		code: 11_000,
	});
}

function makeAccounts(
	hooks: {
		afterUser?: (id: string) => Promise<void>;
		beforeAccount?: () => void;
	} = {}
) {
	const users = new Map<string, StoredUser>();
	const accounts: StoredAccount[] = [];
	let next = 0;
	const fake = {
		createAccount: async (row: StoredAccount) => {
			await Promise.resolve();
			hooks.beforeAccount?.();
			if (
				accounts.some(
					(a) => a.providerId === row.providerId && a.accountId === row.accountId
				)
			) {
				throw duplicateKey();
			}
			accounts.push({ ...row });
			return row;
		},
		createUser: async (row: Omit<StoredUser, "createdAt" | "id" | "updatedAt">) => {
			await Promise.resolve();
			if ([...users.values()].some((u) => u.email === row.email)) {
				throw duplicateKey();
			}
			next += 1;
			const user = {
				...row,
				createdAt: new Date(),
				id: `user-${next}`,
				updatedAt: new Date(),
			};
			users.set(user.id, user);
			// The row is in; sign-up hooks (a Polar customer) run before it returns.
			await hooks.afterUser?.(user.id);
			return user;
		},
		deleteUser: async (id: string) => {
			users.delete(id);
		},
		findAccountByProviderId: async (accountId: string, providerId: string) =>
			accounts.find(
				(a) => a.accountId === accountId && a.providerId === providerId
			) ?? null,
		findUserByEmail: async (email: string) => {
			const user = [...users.values()].find((u) => u.email === email);
			return user ? { accounts: [], user } : null;
		},
		findUserById: async (id: string) => users.get(id) ?? null,
	};
	return { accounts, fake: fake as unknown as SteamAccounts, users };
}

const originalFetch = globalThis.fetch;

beforeEach(() => {
	// No Steam profile, after a while, as a slow Steam answer would be.
	globalThis.fetch = (async () => {
		await new Promise((resolve) => setTimeout(resolve, 20));
		return new Response("", { status: 404 });
	}) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	setAccountDataHandler(null);
});

test("two makers at once leave one user and one account", async () => {
	const { accounts, fake, users } = makeAccounts();
	const [first, second] = await Promise.all([
		registerSteamPlayer(fake, STEAM_ID),
		registerSteamPlayer(fake, STEAM_ID),
	]);
	expect(first.user.id).toBe(second.user.id);
	expect(users.size).toBe(1);
	expect(accounts).toHaveLength(1);
	expect(accounts[0]?.userId).toBe(first.user.id);
});

test("a user left without its account by a stopped maker gets it", async () => {
	const { accounts, fake, users } = makeAccounts();
	await (fake.createUser as unknown as (row: object) => Promise<unknown>)({
		email: steamStandInEmail(STEAM_ID),
		emailVerified: true,
		name: "Steam 000042",
	});
	const { user } = await registerSteamPlayer(fake, STEAM_ID);
	expect(users.size).toBe(1);
	expect(user.id).toBe("user-1");
	expect(accounts).toEqual([
		expect.objectContaining({ accountId: STEAM_ID, userId: "user-1" }),
	]);
});

test("a Steam ID taken meanwhile by an account with a real address", async () => {
	const { accounts, fake, users } = makeAccounts({
		// The owner, a joined account with a mailbox, lands between this
		// maker's user and its account row.
		beforeAccount: () => {
			if (accounts.length === 0) {
				users.set("owner", {
					createdAt: new Date(),
					email: "merc@example.com",
					emailVerified: true,
					id: "owner",
					name: "Merc",
					updatedAt: new Date(),
				});
				accounts.push({
					accountId: STEAM_ID,
					providerId: "steam",
					userId: "owner",
				});
			}
		},
	});
	const { user } = await registerSteamPlayer(fake, STEAM_ID);
	expect(user.id).toBe("owner");
	expect([...users.keys()]).toEqual(["owner"]);
	expect(accounts).toHaveLength(1);
});

test("a slow maker keeps the user the other maker finished for it", async () => {
	const { accounts, fake, users } = makeAccounts({
		// The first maker's sign-up hooks outlast the other maker's wait
		// (10 tries 100 ms apart), so the other one adds the account first.
		afterUser: async (id) => {
			if (id === "user-1") {
				await new Promise((resolve) => setTimeout(resolve, 1300));
			}
		},
	});
	const [first, second] = await Promise.all([
		registerSteamPlayer(fake, STEAM_ID),
		registerSteamPlayer(fake, STEAM_ID),
	]);
	expect(first.user.id).toBe("user-1");
	expect(second.user.id).toBe("user-1");
	expect([...users.keys()]).toEqual(["user-1"]);
	expect(accounts).toEqual([
		expect.objectContaining({ accountId: STEAM_ID, userId: "user-1" }),
	]);
});

/** Notes each ban the maker asks to carry; the first `failures` calls fail. */
function noteCarriedBans(accounts: readonly StoredAccount[], failures = 0) {
	const carried: { accountRows: number; steamId: string; userId: string }[] =
		[];
	let left = failures;
	setAccountDataHandler({
		carryBan: (input) => {
			carried.push({ ...input, accountRows: accounts.length });
			left -= 1;
			return left >= 0
				? Promise.reject(new Error("database is down"))
				: Promise.resolve();
		},
		join: () => Promise.resolve(),
		steamLinked: () => Promise.resolve(),
	});
	return carried;
}

test("a new account gets its Steam ID's ban before the Steam ID", async () => {
	const { accounts, fake } = makeAccounts();
	const carried = noteCarriedBans(accounts);
	const first = await registerSteamPlayer(fake, STEAM_ID);
	const again = await registerSteamPlayer(fake, STEAM_ID);
	expect([first.created, again.created]).toEqual([true, false]);
	// Once: an account that has the Steam ID already is not looked at again.
	expect(carried).toEqual([
		{ accountRows: 0, steamId: STEAM_ID, userId: "user-1" },
	]);
});

test("a ban that could not be carried leaves no account, and the next try carries it", async () => {
	const { accounts, fake, users } = makeAccounts();
	const carried = noteCarriedBans(accounts, 1);
	await expect(registerSteamPlayer(fake, STEAM_ID)).rejects.toThrow(
		"database is down"
	);
	expect(accounts).toHaveLength(0);

	const { user } = await registerSteamPlayer(fake, STEAM_ID);
	expect(user.id).toBe("user-1");
	expect(users.size).toBe(1);
	expect(accounts).toHaveLength(1);
	expect(carried).toEqual([
		{ accountRows: 0, steamId: STEAM_ID, userId: "user-1" },
		{ accountRows: 0, steamId: STEAM_ID, userId: "user-1" },
	]);
});

test("duplicate key errors are known however they are wrapped", () => {
	expect(isDuplicateKey(duplicateKey())).toBe(true);
	expect(isDuplicateKey(new Error("x", { cause: duplicateKey() }))).toBe(true);
	expect(isDuplicateKey({ code: 11_000 })).toBe(true);
	expect(isDuplicateKey(new Error("network"))).toBe(false);
	expect(isDuplicateKey(null)).toBe(false);
});
