import { SPEC_PATH } from "../document";
import { tagged } from "../spec-types";

export const statusOperations = tagged("Status", [
	{
		access: "public",
		description: "Answers the plain text `OK` while the API process runs.",
		method: "get",
		path: "/",
		response: { description: "The API is running.", text: true },
		summary: "Liveness",
	},
	{
		access: "public",
		description:
			"Answers that the API is up, with its clock. It reads no database, so it says the process runs, not that every store is reachable.",
		method: "get",
		path: "/health",
		response: { description: "The API is up.", json: "HealthAnswer" },
		summary: "Health check",
	},
	{
		access: "public",
		description:
			"This document: the OpenAPI 3.1 description of the status, queue and party routes, built from the API's own route definitions. Cached for five minutes.",
		method: "get",
		path: SPEC_PATH,
		response: {
			description: "The OpenAPI document.",
			json: "OpenApiDocument",
		},
		summary: "OpenAPI document",
	},
]);
