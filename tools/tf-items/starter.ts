// The starter set (--starter <file>): the stock weapons and the items named
// in the starter file ("class: Item name" per line), so a preview needs only
// a small conversion. Writes models-starter.txt and icons-starter.txt, and
// starter-items.json (each named item's definition index) next to the file.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { type ClassId, STOCK_ITEMS, TF_CLASSES } from "../tf-schema/classes";
import type { Catalogs } from "./catalog";
import { entryModels, writeList } from "./lists";

export function writeStarterLists(
	dir: string,
	starterPath: string,
	catalogs: Catalogs
): void {
	const models = new Set<string>();
	const icons = new Set<string>();
	const add = (classId: string, defindex: string | number) => {
		const entry = catalogs.byClass.get(classId as ClassId)?.[String(defindex)];
		if (!entry) {
			console.warn(`starter: ${classId} has no item ${defindex}`);
			return;
		}
		for (const key of entryModels(entry)) {
			models.add(key);
		}
		if (entry.i) {
			icons.add(entry.i);
		}
	};
	for (const [classId] of TF_CLASSES) {
		for (const defindex of Object.values(STOCK_ITEMS[classId])) {
			add(classId, defindex);
		}
	}
	const resolvedStarter: Record<string, Record<string, number>> = {};
	for (const line of readFileSync(starterPath, "utf8").split(/\r?\n/)) {
		const clean = line.replace(/#.*$/, "").trim();
		const cut = clean.indexOf(":");
		if (!clean || cut < 0) {
			continue;
		}
		const classId = clean.slice(0, cut).trim().toLowerCase();
		const wanted = clean.slice(cut + 1).trim();
		// TF2 puts "The" in front of some names; the starter file may leave it out.
		const found = [
			...(catalogs.byName.get(wanted.toLowerCase()) ?? []),
			...(catalogs.byName.get(`the ${wanted.toLowerCase()}`) ?? []),
		].find((entry) => entry.classes.includes(classId));
		if (!found) {
			console.warn(`starter: no "${wanted}" for ${classId}`);
			continue;
		}
		add(classId, found.defindex);
		resolvedStarter[classId] ??= {};
		(resolvedStarter[classId] as Record<string, number>)[wanted] = Number(
			found.defindex
		);
	}
	writeList(dir, "models-starter.txt", models);
	writeList(dir, "icons-starter.txt", icons);
	writeFileSync(
		join(dirname(starterPath), "starter-items.json"),
		`${JSON.stringify(resolvedStarter, null, "\t")}\n`
	);
	console.log(`starter: ${models.size} models, ${icons.size} icons`);
}
