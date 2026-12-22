import { client, disconnectDatabase } from "@renown/db";

import { resetSecondStep } from "./admin-team-store";
import { readMethods } from "./second-step-store";
import { storedUserIds } from "./steam-account";

// Lets the only owner back in after they lose their device and their recovery
// codes. Runs inside the API's container, so it takes access to the host:
//
//   bun apps/server/src/recover-second-step.ts <Steam ID> "<why>" [--yes]
//
// Without --yes it only shows whose account it is and what is set up. With
// it, it does what an admin's reset does (routes/admin-team.ts): takes away
// the authenticator, passkeys and recovery codes, signs the account out
// everywhere and writes the staff log. The person signs in with Steam and
// sets it up again. Docs: docs/internal/two-step-sign-in.md.

const [steamId = "", reason = "", sure] = process.argv.slice(2);

interface StoredUser {
	_id: ReturnType<typeof storedUserIds>[number];
	name?: string;
	role?: string;
}

async function recover(): Promise<string> {
	if (!(/^[0-9]{17}$/.test(steamId) && reason.trim().length >= 3)) {
		return 'Usage: recover-second-step.ts <Steam ID> "<why>" [--yes]';
	}
	const account = await client
		.collection<{ userId?: unknown }>("account")
		.findOne({ accountId: steamId, providerId: "steam" });
	if (!account?.userId) {
		return "No account has this Steam ID";
	}
	const userId = String(account.userId);
	const user = await client
		.collection<StoredUser>("user")
		.findOne({ _id: { $in: storedUserIds(userId) } });
	const methods = (await readMethods(client, [userId])).get(userId);
	const who = `${user?.name ?? "No name"} (${user?.role ?? "user"}): authenticator ${methods?.app ? "on" : "off"}, passkeys ${methods?.passkeys ?? 0}`;
	if (sure !== "--yes") {
		return `${who}\nNothing changed. Add --yes to reset it.`;
	}
	const reset = await resetSecondStep(
		client,
		{ id: "server", name: "Server recovery", role: "admin" },
		userId,
		reason.trim().slice(0, 200),
		new Date()
	);
	return reset.ok
		? `${who}\nReset. Sign in with Steam and set it up again.`
		: `${who}\nNothing to reset.`;
}

try {
	console.log(await recover());
} finally {
	await disconnectDatabase();
}
