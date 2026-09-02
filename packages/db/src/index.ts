import { env } from "@renown/env/server";
import { MongoClient } from "mongodb";

const mongoClient = new MongoClient(env.DATABASE_URL);
await mongoClient.connect();

const client = mongoClient.db();

async function disconnectDatabase() {
	await mongoClient.close();
}

export { client, disconnectDatabase };
