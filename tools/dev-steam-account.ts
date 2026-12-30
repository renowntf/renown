// A Steam-linked account for a LOCAL dev stack, so the Steam-only screens
// (backpack, Locker, loadout, party, queue, daily duty, birthday, pass claim)
// can be seen signed in without Steam. It makes an email account with
// better-auth's own sign-up code (the Polar plugin left out, so no Polar
// call) and links the dev Steam ID (dev-steam-guard.ts) to it the way the
// Steam sign-in stores it: one "account" row with providerId "steam". No auth
// code changes; the account signs in through the site's real /login form.
//
// Usage (dev flag and a local database only, devSteamRefusal):
//   RENOWN_DEV_STEAM=1 DATABASE_URL=mongodb://127.0.0.1:27017/<db> \
//     bun tools/dev-steam-account.ts <email> <password> [number] [name]
// Each number is another made-up Steam ID, for a party of several accounts.

import { createRequire } from "node:module";

import { devSteamId, devSteamRefusal } from "./dev-steam-guard";

const refusal = devSteamRefusal(process.env);
if (refusal) {
	console.error(refusal);
	process.exit(1);
}

const [email, password, number = "0", name = "Local Dev Steam Merc"] =
	process.argv.slice(2);
if (!(email && password && password.length >= 8)) {
	console.error(
		"usage: bun tools/dev-steam-account.ts <email> <password of 8 or more> [number] [name]"
	);
	process.exit(1);
}

const steamId = devSteamId(Number(number));

const fromAuth = createRequire(
	new URL("../packages/auth/package.json", import.meta.url)
);
const { betterAuth } = fromAuth("better-auth") as typeof import("better-auth");
const { mongodbAdapter } = fromAuth(
	"better-auth/adapters/mongodb"
) as typeof import("better-auth/adapters/mongodb");
const { MongoClient, ObjectId } = fromAuth(
	"mongodb"
) as typeof import("mongodb");

const mongo = new MongoClient(process.env.DATABASE_URL ?? "");
await mongo.connect();
const db = mongo.db();
const auth = betterAuth({
	baseURL: "http://localhost:8787",
	database: mongodbAdapter(db),
	emailAndPassword: { enabled: true },
	secret:
		process.env.BETTER_AUTH_SECRET ?? "local-dev-steam-secret-0123456789abcdef",
});

const known = await db
	.collection<{ _id: InstanceType<typeof ObjectId>; email: string }>("user")
	.findOne({ email: email.toLowerCase() });
const userId = known
	? known._id
	: new ObjectId(
			(await auth.api.signUpEmail({ body: { email, name, password } }))
				.user.id
		);

const accounts = db.collection("account");
const taken = await accounts.findOne({
	accountId: steamId,
	providerId: "steam",
});
if (taken && String(taken.userId) !== String(userId)) {
	console.error("The dev Steam ID is linked to another local account already.");
	await mongo.close();
	process.exit(1);
}
const now = new Date();
await accounts.updateOne(
	{ providerId: "steam", userId },
	{
		$set: { accountId: steamId, updatedAt: now },
		$setOnInsert: { createdAt: now, providerId: "steam", userId },
	},
	{ upsert: true }
);
console.log(
	JSON.stringify({
		email,
		name,
		steamId,
		userId: String(userId),
	})
);
await mongo.close();
