// A merc's files, asked for the moment he is wanted. His stage needs three.js
// and its own code first, then his model, then the list of items, then what he
// wears: one after the other, each waiting a round trip on a phone. Here they
// all start together, and the stage finds them on their way
// (lib/model-store.ts, fetchJsonOnce).

import type { TfClassLoadout } from "@renown/game-data";

import { startModelFile } from "../model-files";
import { itemModelUrl } from "../tf-stage/assets";
import { mercOutfit, TF_ASSET_URL, tfCatalog, tfStances } from "./catalog";

/** What he wears, as his stage is told. */
export interface MercWear {
	classId: string;
	hold?: string;
	loadout: TfClassLoadout;
	/** The animation file of the pose he stands in. */
	poseFile?: string;
}

/**
 * Starts the downloads of a merc who is about to stand on a stage: his model
 * and, given what he wears, his stand poses, his pose and every item model. A file
 * that fails is left to the stage, which tries again and logs it. They stop
 * with `signal`, unless a stage waits for them.
 */
export async function startMercFiles(
	modelUrl: string,
	wear: MercWear | undefined,
	signal: AbortSignal
): Promise<void> {
	startModelFile(modelUrl, signal);
	if (!wear) {
		return;
	}
	if (wear.poseFile) {
		startModelFile(wear.poseFile, signal);
	}
	const [catalog] = await Promise.all([
		tfCatalog(wear.classId).catch(() => null),
		tfStances(wear.classId).catch(() => null),
	]);
	if (!catalog || signal.aborted) {
		return;
	}
	const { items } = mercOutfit(catalog, wear.loadout, { hold: wear.hold });
	for (const { model } of items) {
		if (model) {
			startModelFile(itemModelUrl(TF_ASSET_URL, model), signal);
		}
	}
}
