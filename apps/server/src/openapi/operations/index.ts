import type { OperationSpec } from "../spec-types";
import { partyOperations } from "./party";
import { queueOperations } from "./queue";
import { statusOperations } from "./status";

// Every operation of the published API, tag by tag in the reference's order
// (../tags.ts). The app's other public routes are on the list of routes not
// described yet (../undescribed.ts) until a tag's file here describes them.

export const OPERATIONS: readonly OperationSpec[] = [
	...statusOperations,
	...queueOperations,
	...partyOperations,
];
