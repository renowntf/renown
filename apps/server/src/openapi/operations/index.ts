import type { OperationSpec } from "../spec-types";
import { arsenalOperations } from "./arsenal";
import { chatOperations } from "./chat";
import { contractOperations } from "./contracts";
import { cosmeticsOperations } from "./cosmetics";
import { discordOperations } from "./discord";
import { enlistmentOperations } from "./enlistment";
import { eventOperations } from "./events";
import { gauntletOperations } from "./gauntlet";
import { liveOperations } from "./live";
import { loadoutOperations } from "./loadout";
import { notificationOperations } from "./notifications";
import { partyOperations } from "./party";
import { portalOperations } from "./portal";
import { profileOperations } from "./profile";
import { progressOperations } from "./progress";
import { promotionOperations } from "./promotions";
import { queueOperations } from "./queue";
import { ratingOperations } from "./ratings";
import { recordsOperations } from "./records";
import { seasonOperations } from "./seasons";
import { statusOperations } from "./status";
import { timedRunOperations } from "./timed-runs";
import { tunableOperations } from "./tunables";

// Every operation of the published API, tag by tag in the reference's order
// (../tags.ts).

export const OPERATIONS: readonly OperationSpec[] = [
	...statusOperations,
	...portalOperations,
	...profileOperations,
	...queueOperations,
	...partyOperations,
	...enlistmentOperations,
	...liveOperations,
	...chatOperations,
	...recordsOperations,
	...timedRunOperations,
	...progressOperations,
	...arsenalOperations,
	...gauntletOperations,
	...contractOperations,
	...seasonOperations,
	...eventOperations,
	...cosmeticsOperations,
	...loadoutOperations,
	...ratingOperations,
	...notificationOperations,
	...promotionOperations,
	...tunableOperations,
	...discordOperations,
];
