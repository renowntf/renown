import { client, disconnectDatabase } from "../packages/db/src/index.ts";
import { DEFAULT_ADMIN_CONFIG } from "../packages/game-data/src/index.ts";

const collection = client.collection("renown_game_config");
const force = process.argv.includes("--force");
const now = new Date();

const seed = {
	...DEFAULT_ADMIN_CONFIG,
	seedVersion: 2,
	updatedAt: now,
};

const result = force
	? await collection.updateOne(
			{ _id: "current" },
			{ $set: seed, $setOnInsert: { createdAt: now } },
			{ upsert: true }
		)
	: await collection.updateOne(
			{ _id: "current" },
			{ $setOnInsert: { ...seed, _id: "current", createdAt: now } },
			{ upsert: true }
		);

console.log(
	force
		? `Season 0 configuration seeded with overwrite (matched=${result.matchedCount})`
		: result.upsertedCount === 1
			? "Season 0 configuration inserted"
			: "Season 0 configuration already exists; no changes made"
);

await disconnectDatabase();
