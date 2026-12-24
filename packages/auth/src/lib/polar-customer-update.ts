import type { Polar } from "@polar-sh/sdk";
import { ResponseValidationError } from "@polar-sh/sdk/models/errors/responsevalidationerror.js";

// The Better Auth plugin sends an account's email and name to Polar after
// every account change and logs only the message of an error. The SDK's
// message for an answer it can't read is "Response validation failed", with
// no hint of what was wrong (renowntf/renown#332). Answers hold customer
// details, so only field names may reach the log, never values.

type UpdateExternal = Polar["customers"]["updateExternal"];

interface Issue {
	errors?: Issue[][];
	path?: PropertyKey[];
}

const ERROR_NAME = /^\w{1,60}$/;

// A union reports the problems of each of its options. The option with the
// fewest is the one the answer was meant to be.
function fieldsOf(issues: Issue[], parent: PropertyKey[] = []): string[] {
	return issues.flatMap((issue) => {
		const path = [...parent, ...(issue.path ?? [])];
		const [closest] = (issue.errors ?? [])
			.filter((option) => option.length > 0)
			.sort((a, b) => a.length - b.length);
		return closest
			? fieldsOf(closest, path)
			: [path.map(String).join(".") || "(whole answer)"];
	});
}

/** The names of the fields the SDK did not accept, without their values. */
export function rejectedFields(error: ResponseValidationError): string[] {
	const issues = (error.cause as { issues?: Issue[] } | undefined)?.issues;
	return [...new Set(fieldsOf(issues ?? []))].sort();
}

function describe(error: ResponseValidationError): string {
	const kind = (error.rawValue as { error?: unknown } | null)?.error;
	const name =
		typeof kind === "string" && ERROR_NAME.test(kind) ? ` ${kind}` : "";
	return `Polar answered ${error.statusCode}${name}, fields the SDK does not accept: ${rejectedFields(error).join(", ") || "unknown"}`;
}

/**
 * Makes `customers.updateExternal` go by Polar's status code. A 2xx means the
 * change is saved, also when the SDK can't read the customer that comes back;
 * nobody uses that customer. Any other answer the SDK can't read stays an
 * error, now with its status and field names.
 */
export function acceptSavedCustomerUpdates(polar: Polar): Polar {
	const { customers } = polar;
	const update: UpdateExternal = customers.updateExternal.bind(customers);
	const noted = new Set<string>();

	customers.updateExternal = async (request, options) => {
		try {
			return await update(request, options);
		} catch (error) {
			if (!(error instanceof ResponseValidationError)) {
				throw error;
			}
			const line = describe(error);
			if (error.statusCode < 200 || error.statusCode > 299) {
				// biome-ignore lint/style/useErrorCause: the SDK's error holds the customer's details
				throw new Error(line);
			}
			if (!noted.has(line)) {
				noted.add(line);
				console.info(`Polar customer update saved. ${line}`);
			}
			return error.rawValue as Awaited<ReturnType<UpdateExternal>>;
		}
	};
	return polar;
}
