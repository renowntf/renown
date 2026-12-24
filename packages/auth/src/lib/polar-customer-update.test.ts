import { afterEach, beforeEach, expect, test } from "bun:test";

import { createPolarClient } from "./polar-client";

// What an account change logs about Polar's answer (renowntf/renown#332).

const EMAIL = "secret-mail@renown.tf";
const NAME = "Secret Name";
const CUSTOMER = {
	avatar_url: "https://renown.tf/avatar.png",
	billing_address: null,
	billing_name: NAME,
	created_at: "2026-12-24T00:00:00Z",
	deleted_at: null,
	email: EMAIL,
	email_verified: false,
	external_id: "test-user",
	first_user_event_at: null,
	id: "test-customer",
	locale: null,
	metadata: {},
	modified_at: null,
	name: NAME,
	organization_id: "test-org",
	tax_id: null,
	type: "individual",
};

const realFetch = globalThis.fetch;
const realInfo = console.info;
let notes: string[] = [];

beforeEach(() => {
	notes = [];
	console.info = (line: string) => {
		notes.push(line);
	};
});

afterEach(() => {
	console.info = realInfo;
	globalThis.fetch = realFetch;
});

function updateWith(status: number, answer: unknown) {
	globalThis.fetch = (() =>
		Promise.resolve(
			new Response(JSON.stringify(answer), {
				headers: { "content-type": "application/json" },
				status,
			})
		)) as unknown as typeof fetch;
	const polar = createPolarClient({
		accessToken: "polar-test-token",
		server: "sandbox",
	});
	return () =>
		polar.customers.updateExternal({
			customerUpdateExternalID: { email: EMAIL, name: NAME },
			externalId: "test-user",
		});
}

async function messageOf(update: () => Promise<unknown>): Promise<string> {
	try {
		await update();
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
	return "no error";
}

test("an answer the SDK knows passes without a note", async () => {
	const update = updateWith(200, CUSTOMER);
	expect((await update()).email).toBe(EMAIL);
	expect(notes).toEqual([]);
});

test("a saved change is no error when the SDK can't read the customer", async () => {
	const update = updateWith(200, { ...CUSTOMER, avatar_url: null });
	expect(await messageOf(update)).toBe("no error");
	expect(await messageOf(update)).toBe("no error");
	expect(notes).toEqual([
		"Polar customer update saved. Polar answered 200, fields the SDK does not accept: avatar_url",
	]);
});

test("a refusal the SDK can't read names status, kind and fields, no values", async () => {
	const update = updateWith(422, {
		detail: `${EMAIL} is taken by ${NAME}`,
		error: "PolarRequestError",
	});
	const message = await messageOf(update);
	expect(message).toBe(
		"Polar answered 422 PolarRequestError, fields the SDK does not accept: detail"
	);
	expect(notes).toEqual([]);
});

test("an error text that is no plain name stays out of the message", async () => {
	const update = updateWith(404, { error: `no ${EMAIL}` });
	const message = await messageOf(update);
	expect(message).toStartWith("Polar answered 404, fields");
	expect(message).not.toContain(EMAIL);
});

test("a refusal the SDK does know stays as it is", async () => {
	const update = updateWith(404, {
		detail: "Not found",
		error: "ResourceNotFound",
	});
	expect(await messageOf(update)).toContain("ResourceNotFound");
});
