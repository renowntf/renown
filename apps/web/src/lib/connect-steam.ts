// Connecting Steam adds a way to sign in, so an account with two-step sign-in
// confirms it before the browser leaves for Steam. The API decides
// (packages/auth steam-openid.ts) and takes each confirmation once.

import {
	confirmActions,
	hasSecondStep,
	SECOND_STEP_CODES,
	type SecondStepStatus,
} from "@renown/game-data";

import { askForStep, type StepPrompt } from "./second-step";

type ReadStatus = () => Promise<Pick<SecondStepStatus, "methods">>;

const readStatus: ReadStatus = async () => {
	const { readSecondStep } = await import("./second-step-api");
	return await readSecondStep();
};

/**
 * True when the browser may go to Steam; false when the person closed the
 * confirm sheet. A status that can't be read goes on too: the API then leads
 * back with the words for what is missing.
 */
export async function confirmConnectSteam({
	prompt = askForStep,
	read = readStatus,
}: {
	prompt?: StepPrompt;
	read?: ReadStatus;
} = {}): Promise<boolean> {
	const status = await read().catch(() => null);
	if (!(status && hasSecondStep(status.methods))) {
		return true;
	}
	return await prompt({
		action: confirmActions.methods,
		code: SECOND_STEP_CODES.confirm,
	});
}
