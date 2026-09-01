import { env } from "@renown/env/server";
import mongoose from "mongoose";

await mongoose.connect(env.DATABASE_URL);

const client = mongoose.connection.getClient().db();

async function disconnectDatabase() {
	await mongoose.disconnect();
}

export { client, disconnectDatabase };
