import { env } from "@renown/env/server";

import { createPolarClient } from "./polar-client";

// The client pins Polar's API version on every request (polar-client.ts).
export const polarClient = createPolarClient({
	accessToken: env.POLAR_ACCESS_TOKEN,
	server: env.POLAR_SERVER,
});
