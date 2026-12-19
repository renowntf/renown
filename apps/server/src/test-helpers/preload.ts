import { createTestEnv, mockRouteModules } from "./route-app";

// Runs before every server test file (bunfig.toml): the app's database,
// settings and sign-in are stand-ins from the start. A test file that needs
// its own puts them over these. So no test can reach the database in a
// developer's .env, and each file runs alone as well as with the others.

process.env.SKIP_ENV_VALIDATION = "1";

mockRouteModules({
	collection: () => {
		throw new Error("This test has no database: give it a fake one first");
	},
	env: createTestEnv(),
	session: () => null,
});
