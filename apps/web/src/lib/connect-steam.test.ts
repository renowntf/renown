import { describe, expect, test } from "bun:test";
import type { SecondStepAsk, SecondStepMethods } from "@renown/game-data";

import {
	goConnectSteam,
	steamLinkUrl,
	steamSignInUrl,
} from "@/components/steam-sign-in-button";

import { confirmConnectSteam } from "./connect-steam";

/** A person who passes the step, or closes the sheet. */
function person(passes: boolean) {
	const asks: SecondStepAsk[] = [];
	const prompt = async (ask: SecondStepAsk) => {
		asks.push(ask);
		return passes;
	};
	return { asks, prompt };
}

const having = (methods: SecondStepMethods) => async () => ({ methods });

describe("before the browser goes to Steam to connect it", () => {
	test("an account without two-step sign-in goes straight on", async () => {
		const { asks, prompt } = person(false);
		const read = having({ app: false, passkeys: 0 });
		expect(await confirmConnectSteam({ prompt, read })).toBe(true);
		expect(asks).toEqual([]);
	});

	test("an authenticator or a passkey asks to confirm first", async () => {
		for (const methods of [
			{ app: true, passkeys: 0 },
			{ app: false, passkeys: 1 },
		]) {
			const { asks, prompt } = person(true);
			const read = having(methods);
			expect(await confirmConnectSteam({ prompt, read })).toBe(true);
			expect(asks).toEqual([{ action: "methods", code: "confirm_it_is_you" }]);
		}
	});

	test("a closed sheet stays on the page", async () => {
		const { prompt } = person(false);
		const read = having({ app: true, passkeys: 0 });
		expect(await confirmConnectSteam({ prompt, read })).toBe(false);
	});

	test("a status that can't be read leaves it to the API", async () => {
		const { asks, prompt } = person(false);
		const read = () => Promise.reject(new Error("offline"));
		expect(await confirmConnectSteam({ prompt, read })).toBe(true);
		expect(asks).toEqual([]);
	});
});

describe("signing in from a run's report", () => {
	test("the way to Steam names the run to come back to", () => {
		const url = new URL(steamSignInUrl("mvm_decoy-1796000000"));
		expect(url.pathname).toBe("/api/auth/steam");
		expect(url.searchParams.get("run")).toBe("mvm_decoy-1796000000");
		expect(new URL(steamSignInUrl()).search).toBe("");
	});
});

describe("the way to Steam from the confirm drawer of a phone", () => {
	const steps = async (passes: boolean) => {
		const done: string[] = [];
		await goConnectSteam({
			confirm: async () => passes,
			go: (url) => done.push(url),
			leave: () => done.push("leaves the page"),
		});
		return done;
	};

	test("the drawer hears that the page is left before the browser goes", async () => {
		expect(await steps(true)).toEqual(["leaves the page", steamLinkUrl()]);
	});

	test("a closed sheet goes nowhere", async () => {
		expect(await steps(false)).toEqual([]);
	});
});
