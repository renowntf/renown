import type { Polar } from "@polar-sh/sdk";

// The Better Auth plugin looks up and creates a Polar customer inside every
// sign-up and turns any error into a failed sign-up, so a Polar outage kept
// new players out (renowntf/renown#264). An account doesn't need the customer
// yet: Polar makes one at checkout from the account's id. So these calls get
// a short time limit, and a failure is one log line instead of an error.

const SIGN_UP_TIMEOUT_MS = 3000;

type Customers = Polar["customers"];

/** What went wrong, without the message: it can hold customer details. */
function kindOf(error: unknown): string {
	const status = (error as { statusCode?: unknown } | null)?.statusCode;
	if (typeof status === "number") {
		return `status ${status}`;
	}
	return error instanceof Error ? error.name : "unknown error";
}

/** Makes the calls of a sign-up answer "no customer" when Polar fails. */
export function keepSignUpsOpen(polar: Polar): Polar {
	const { customers } = polar;
	const list: Customers["list"] = customers.list.bind(customers);
	const create: Customers["create"] = customers.create.bind(customers);
	const update: Customers["update"] = customers.update.bind(customers);

	async function orNothing<T>(
		what: string,
		call: Promise<T>,
		nothing: unknown
	): Promise<T> {
		try {
			return await call;
		} catch (error) {
			console.warn(`Polar customer ${what} skipped: ${kindOf(error)}`);
			return nothing as T;
		}
	}

	customers.list = (request, options) =>
		orNothing(
			"lookup",
			list(request, { timeoutMs: SIGN_UP_TIMEOUT_MS, ...options }),
			{ result: { items: [] } }
		);
	customers.create = (request, options) =>
		orNothing(
			"creation",
			create(request, { timeoutMs: SIGN_UP_TIMEOUT_MS, ...options }),
			undefined
		);
	customers.update = (request, options) =>
		orNothing(
			"link",
			update(request, { timeoutMs: SIGN_UP_TIMEOUT_MS, ...options }),
			undefined
		);
	return polar;
}
