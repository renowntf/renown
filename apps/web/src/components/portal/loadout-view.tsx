"use client";

// Loadout, laid out like TF2's own class loadout screen: the class name and
// the nine class tiles across the top, the weapon boxes down the left, the
// merc in 3D in the middle, and the spell, class upgrades and cosmetics down
// the right. A spell book like the backpack sits underneath.
//
// Two sources meet here, and every box says which it is: TF2 (the items the
// merc really wears, from the Steam backpack, and the last run's Upgrade
// Station buys) and Renown (tokens, spells and the Locker).

import type { PortalSnapshot } from "@renown/game-data";
import { SPELLS } from "@renown/game-data";
import { useState } from "react";

import { type CosmeticKind, wornId } from "../cosmetics/types";
import { useCosmeticCatalog, useMyCosmetics } from "../cosmetics/use-cosmetics";
import { ClassMasteryPanel, masteryOf } from "./class-mastery";
import type { TokenInventory } from "./items-view";
import {
	boxBuys,
	boxItem,
	TfCosmeticsPanel,
	WeaponCard,
	weaponBoxesFor,
} from "./loadout-parts";
import {
	bestTier,
	cosmeticsNote,
	LOADOUT_CLASSES,
	type LoadoutClass,
	STOCK_LOADOUT,
	tokenCounts,
} from "./loadout-view-data";
import { TfLoadoutNote, TokenLine } from "./loadout-view-marks";
import { useLoadoutPage } from "./loadout-view-page";
import {
	LoadoutHeader,
	LockerPanel,
	SpellAndClassStack,
	SpellBook,
} from "./loadout-view-panels";
import { LockerView, type LockerYou } from "./locker-view";
import { MercStage } from "./merc-stage";
import { AuthStrip, CLASS_ICON_URLS } from "./shared";
import { useTfCatalog, useTfLoadout } from "./use-tf-loadout";
import { WeaponMasteryPanel } from "./weapon-mastery";

import "../../styles/loadout.css";

export function LoadoutView({
	authenticated,
	inventory,
	snapshot,
	you,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	snapshot: PortalSnapshot;
	/** The signed-in merc, for the Locker's card preview. */
	you?: LockerYou;
}) {
	const { lockerKind, openPage, page } = useLoadoutPage();
	const catalogAnswer = useCosmeticCatalog();
	const { answer: myCosmetics } = useMyCosmetics(authenticated);
	const wornItem = (kind: CosmeticKind) => {
		const id =
			myCosmetics.status === "ready"
				? wornId(myCosmetics.data.equipped, kind)
				: null;
		return id && catalogAnswer.status === "ready"
			? catalogAnswer.data.find((item) => item.id === id)
			: undefined;
	};
	const [selectedClass, setSelectedClass] = useState<LoadoutClass>("soldier");
	const { refresh: refreshTf, state: tfLoadout } = useTfLoadout(authenticated);
	const tfCatalogNow = useTfCatalog(selectedClass);
	const merc =
		LOADOUT_CLASSES.find((entry) => entry.id === selectedClass) ??
		LOADOUT_CLASSES[0];
	if (!merc) {
		return null;
	}
	const classIcon = CLASS_ICON_URLS[merc.id] ?? "/assets/tf2/class-soldier.png";
	const classCounts = tokenCounts(inventory, "class", merc.id);
	const classBest = bestTier(classCounts);
	const equipped = SPELLS.find(
		(spell) => spell.id === snapshot.profile.equippedSpell
	);
	const ownedSpells = new Set(snapshot.profile.spellTokens);
	// What the merc really has equipped in TF2, from the Steam backpack.
	const tfWorn =
		tfLoadout.kind === "ready"
			? (tfLoadout.loadout.classes[merc.id] ?? [])
			: null;
	// The last run's Upgrade Station buys: the plugin records them, so a
	// private backpack still has them.
	const lastRuns =
		tfLoadout.kind === "ready" || tfLoadout.kind === "private"
			? tfLoadout.lastRun
			: null;
	const run = lastRuns?.[merc.id];
	const boxes = weaponBoxesFor(merc.id);
	const tfNote = cosmeticsNote(tfLoadout);

	// TF2's loadout has the class screen and the item picker; here the Locker
	// is the picker for every cosmetic slot.
	const pageSwitch = (
		<nav aria-label="Loadout pages" className="lk-switch">
			<button
				aria-pressed={page === "class"}
				onClick={() => openPage("class")}
				type="button"
			>
				Class loadout
			</button>
			<button
				aria-pressed={page === "locker"}
				onClick={() => openPage("locker")}
				type="button"
			>
				Locker
			</button>
		</nav>
	);

	if (page === "locker") {
		return (
			<div className="rn-view ld-screen">
				{pageSwitch}
				<LockerView
					authenticated={authenticated}
					initialKind={lockerKind}
					key={lockerKind}
					onBack={() => openPage("class")}
					you={you}
				/>
			</div>
		);
	}

	return (
		<div className="rn-view ld-screen">
			{pageSwitch}
			{authenticated ? null : <AuthStrip what="see your loadout" />}

			<section
				aria-label="Class loadout"
				className="ld"
				data-testid="loadout-shell"
			>
				{/* ---------- Top: class name and the nine class tiles ---------- */}
				<LoadoutHeader
					authenticated={authenticated}
					classIcon={classIcon}
					merc={merc}
					onSelect={setSelectedClass}
					selectedClass={selectedClass}
					snapshot={snapshot}
				/>

				<div className="ld-body">
					{/* ---------- Left: the weapon boxes ---------- */}
					<ul
						aria-label="Weapons"
						className="ld-col ld-col--left"
						data-count={boxes.length}
					>
						{boxes.map((box) => {
							const item = boxItem(box, tfCatalogNow, tfWorn);
							return (
								<WeaponCard
									box={box}
									item={item}
									key={box.tf}
									run={run ? boxBuys(merc.id, run, box) : undefined}
									tokens={
										<TokenLine
											box={box}
											classLabel={merc.label}
											inventory={inventory}
											itemName={item.name}
										/>
									}
								/>
							);
						})}
					</ul>

					{/* ---------- Middle: the merc ---------- */}
					<div className="ld-stage">
						<span aria-hidden="true" className="ld-stage__glow" />
						<span aria-hidden="true" className="ld-stage__floor" />
						<MercStage
							classId={merc.id}
							fallbackSrc={classIcon}
							label={merc.label}
							loadout={tfWorn ?? STOCK_LOADOUT}
						/>
						<TfLoadoutNote onRefresh={refreshTf} state={tfLoadout} />
					</div>

					{/* ---------- Right: spell, class upgrades, cosmetics ---------- */}
					<div className="ld-col ld-col--right">
						<SpellAndClassStack
							classBest={classBest}
							classCounts={classCounts}
							equipped={equipped}
							lastRuns={lastRuns}
							merc={merc}
							run={run}
						/>

						{/* What the merc wears in TF2, then the Renown Locker: two
						    panels, each tagged with where it comes from. */}
						<TfCosmeticsPanel
							catalog={tfCatalogNow}
							classLabel={merc.label}
							note={tfNote}
							worn={tfWorn}
						/>
						{/* Without Steam the panel above is this screen's one ask: the
						    Locker's slots, which the site cannot read, are left out. */}
						{tfNote.kind === "steam" ? null : (
							<LockerPanel onOpen={openPage} wornItem={wornItem} />
						)}
					</div>
				</div>

				{/* ---------- The class's mastery track ---------- */}
				<ClassMasteryPanel
					classId={merc.id}
					mastery={masteryOf(snapshot, authenticated, merc.id)}
				/>
				<WeaponMasteryPanel authenticated={authenticated} classId={merc.id} />

				{/* ---------- Underneath: the spell book, like the backpack ---------- */}
				<SpellBook equipped={equipped} ownedSpells={ownedSpells} />
			</section>
		</div>
	);
}
