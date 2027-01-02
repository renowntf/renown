"use client";

// Loadout, laid out like TF2's own class loadout screen: the class name and
// the nine class portraits across the top, the weapon tiles down the left,
// the merc in 3D in the middle and the cosmetics he wears in TF2 down the
// right, each tile the backpack icon over the name in its quality colour.
//
// Two sources meet here. Around the merc is TF2: the items he really wears,
// from the Steam backpack, and the last run's Upgrade Station buys. The row
// under him is Renown: the spell, the class tokens, the hat and the paint.
//
// Everything you own and wear is here, on one row of shelves in the same
// order as the Store's (shelves.ts): Class and the lobby backgrounds first
// (lobby/lobby-looks.tsx), then each cosmetic kind, the taunt bar and the
// spell book. The Store sells; this is where you wear.

import type { PortalSnapshot } from "@renown/game-data";
import { SPELLS } from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";

import { type CosmeticKind, wornId } from "../cosmetics/types";
import { useCosmeticCatalog, useMyCosmetics } from "../cosmetics/use-cosmetics";
import { useMarks } from "../shell/new-marks";
import { useTabSlide } from "../tab-slide";
import { ClassMasteryPanel, masteryOf } from "./class-mastery";
import type { TokenInventory } from "./items-view";
import {
	FinishDialog,
	LoadoutTaunts,
	LobbyLooks,
	LockerView,
} from "./lazy-loadout";
import { FinishButton, useWeaponFinishes } from "./loadout-finishes";
import { useHeldWeapon } from "./loadout-hold";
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
import { type LoadoutPage, useLoadoutPage } from "./loadout-view-page";
import {
	LoadoutHeader,
	LockerPanel,
	SpellAndClassStack,
	SpellBook,
} from "./loadout-view-panels";
import type { LockerYou } from "./locker-view";
import { MercStage } from "./merc-stage";
import { cosmeticThing } from "./new-things";
import { usePublishOwnedCosmetics } from "./owned-cosmetic-marks";
import { AuthStrip } from "./shared";
import { ShelfLayout, type ShelfTab, ShelfTabs } from "./shelf-tabs";
import { isKindShelf, SHELVES } from "./shelves";
import { usePaintKits } from "./use-paint-kits";
import { useTfCatalog, useTfLoadout } from "./use-tf-loadout";
import { WeaponMasteryPanel } from "./weapon-mastery";

import "../../styles/loadout.css";

/** Class and the lobby backgrounds, then every shelf, in the Store's order.
 * The loading screens share the lobby backgrounds' page. */
const LOADOUT_TABS: readonly ShelfTab<LoadoutPage>[] = [
	{ group: "lead", id: "class", label: "Class" },
	{ group: "lead", id: "lobby", label: "Lobby backgrounds" },
	...SHELVES.filter((shelf) => shelf.group !== "site"),
];
const LOADOUT_PAGES = LOADOUT_TABS.map((tab) => tab.id);

export function LoadoutView({
	authenticated,
	inventory,
	missionPhoto,
	snapshot,
	you,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	/** The photograph of the mission on the order sheet, for the lobby
	 * backgrounds that follow it. */
	missionPhoto: string;
	snapshot: PortalSnapshot;
	/** The signed-in merc, for the Locker's card preview. */
	you?: LockerYou;
}) {
	const { openPage, page } = useLoadoutPage();
	const openTab = page === "loading" ? "lobby" : page;
	const slide = useTabSlide<LoadoutPage>({
		ids: LOADOUT_PAGES,
		onPick: openPage,
		value: openTab,
	});
	const catalogAnswer = useCosmeticCatalog();
	const { answer: myCosmetics } = useMyCosmetics(authenticated);
	// A cosmetic that came since the merc last looked wears the game's "!",
	// and so does its shelf (shell/new-marks.ts).
	usePublishOwnedCosmetics(authenticated);
	const { fresh } = useMarks();
	const freshKinds = new Set<string>(
		fresh.size > 0 && catalogAnswer.status === "ready"
			? catalogAnswer.data
					.filter((item) => fresh.has(cosmeticThing(item.id)))
					.map((item) => (item.kind === "loading" ? "lobby" : item.kind))
			: []
	);
	const tabs = LOADOUT_TABS.map((tab) =>
		freshKinds.has(tab.id) ? { ...tab, marked: true } : tab
	);
	const wornItem = (kind: CosmeticKind) => {
		const id =
			myCosmetics.status === "ready"
				? wornId(myCosmetics.data.equipped, kind)
				: null;
		return id && catalogAnswer.status === "ready"
			? catalogAnswer.data.find((item) => item.id === id)
			: undefined;
	};
	const [selectedClass, setSelectedClass] = useBackState<LoadoutClass>(
		"loadout:class",
		"soldier"
	);
	const {
		check: tfCheck,
		refresh: refreshTf,
		state: tfLoadout,
	} = useTfLoadout(authenticated);
	const tfCatalogNow = useTfCatalog(selectedClass);
	const paintKits = usePaintKits();
	// What the merc really has equipped in TF2, from the Steam backpack.
	const tfWorn =
		tfLoadout.kind === "ready"
			? (tfLoadout.loadout.classes[selectedClass] ?? [])
			: null;
	const weaponFinishes = useWeaponFinishes(
		authenticated,
		selectedClass,
		tfWorn
	);
	const held = useHeldWeapon(
		selectedClass,
		tfCatalogNow,
		tfWorn ?? STOCK_LOADOUT
	);
	const merc =
		LOADOUT_CLASSES.find((entry) => entry.id === selectedClass) ??
		LOADOUT_CLASSES[0];
	if (!merc) {
		return null;
	}
	const classCounts = tokenCounts(inventory, "class", merc.id);
	const classBest = bestTier(classCounts);
	const equipped = SPELLS.find(
		(spell) => spell.id === snapshot.profile.equippedSpell
	);
	const ownedSpells = new Set(snapshot.profile.spellTokens);
	// The last run's Upgrade Station buys: the plugin records them, so a
	// private backpack still has them.
	const lastRuns =
		tfLoadout.kind === "ready" || tfLoadout.kind === "private"
			? tfLoadout.lastRun
			: null;
	const run = lastRuns?.[merc.id];
	const boxes = weaponBoxesFor(merc.id);
	const tfNote = cosmeticsNote(tfLoadout);

	// TF2's loadout has the class screen and the item picker; here each
	// shelf is the picker for its kind.
	const shelfRow = (
		<ShelfTabs
			label="Loadout"
			onPick={openPage}
			row={slide.row}
			tabs={tabs}
			value={slide.open}
		/>
	);

	const shelfPage = (shelf: LoadoutPage) => {
		// The loading screens are on the lobby's page.
		const slot = page === "loading" ? page : "lobby";
		return (
			<section
				aria-label={LOADOUT_TABS.find((tab) => tab.id === shelf)?.label}
				className="ld-shelf"
				key={shelf}
				role="tabpanel"
				{...slide.pane(shelf)}
			>
				{shelf === "lobby" ? (
					<LobbyLooks
						authenticated={authenticated}
						initialSlot={slot}
						key={slot}
						missionPhoto={missionPhoto}
					/>
				) : null}
				{shelf !== "class" && shelf !== "lobby" && isKindShelf(shelf) ? (
					<LockerView
						authenticated={authenticated}
						kind={shelf}
						season={snapshot.season}
						you={you}
					/>
				) : null}
				{shelf === "taunts" ? (
					<LoadoutTaunts authenticated={authenticated} />
				) : null}
				{shelf === "spells" ? (
					<SpellBook equipped={equipped} ownedSpells={ownedSpells} />
				) : null}
			</section>
		);
	};

	const classPage = () => (
		<section
			aria-label="Class loadout"
			className="ld"
			data-testid="loadout-shell"
			key="class"
			{...slide.pane("class")}
		>
			{authenticated ? null : <AuthStrip what="see your loadout" />}

			{/* ---------- Top: class name and the nine class tiles ---------- */}
			<LoadoutHeader
				authenticated={authenticated}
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
						const item = boxItem(box, tfCatalogNow, tfWorn, paintKits);
						return (
							<WeaponCard
								box={box}
								finish={
									<FinishButton
										box={box}
										finishes={weaponFinishes.finishes(box)}
										onOpen={weaponFinishes.open}
										sheen={weaponFinishes.sheen}
										sheenBox={weaponFinishes.sheenBox(box)}
									/>
								}
								hold={held.holdControl(box.tf)}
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
						hold={held.hold}
						label={merc.label}
						loadout={weaponFinishes.dress(tfWorn ?? STOCK_LOADOUT)}
						zoomable
					/>
					<TfLoadoutNote
						check={tfCheck}
						classId={merc.id}
						onRefresh={refreshTf}
						state={tfLoadout}
					/>
				</div>

				{/* ---------- Right: the cosmetics worn in TF2 ---------- */}
				<div className="ld-col ld-col--right">
					<TfCosmeticsPanel
						catalog={tfCatalogNow}
						classLabel={merc.label}
						note={tfNote}
						worn={tfWorn}
					/>
				</div>
			</div>

			{/* ---------- Under the merc: what Renown adds ---------- */}
			<section aria-labelledby="ld-kit" className="ld-kit">
				<h3 className="ld-kit__head" id="ld-kit">
					<span className="ld-panel__tag">Renown</span>
					Spell, tokens and cosmetics
				</h3>
				<SpellAndClassStack
					classBest={classBest}
					classCounts={classCounts}
					equipped={equipped}
					merc={merc}
					run={run}
				/>
				{/* Without Steam the panel above is this screen's one ask: the
				    Renown slots, which the site cannot read, are left out. */}
				{tfNote.kind === "steam" ? null : (
					<LockerPanel onOpen={openPage} wornItem={wornItem} />
				)}
			</section>

			{/* ---------- The class's mastery track ---------- */}
			<ClassMasteryPanel
				classId={merc.id}
				mastery={masteryOf(snapshot, authenticated, merc.id)}
			/>
			<WeaponMasteryPanel authenticated={authenticated} classId={merc.id} />
		</section>
	);

	return (
		<div className="rn-view ld-screen">
			<ShelfLayout shelves={shelfRow}>
				{slide.shown.map((entry) =>
					entry === "class" ? classPage() : shelfPage(entry)
				)}

				{openTab === "class" && weaponFinishes.sheet ? (
					<FinishDialog
						box={weaponFinishes.sheet.of}
						classLabel={merc.label}
						finishes={weaponFinishes.finishes(weaponFinishes.sheet.of)}
						key={weaponFinishes.sheet.key}
						onClose={weaponFinishes.sheet.close}
						onOpenSheens={() => {
							weaponFinishes.shut();
							openPage("sheen");
						}}
						setSheen={weaponFinishes.setSheen}
						sheen={weaponFinishes.sheen}
						sheenBox={weaponFinishes.sheenBox(weaponFinishes.sheet.of)}
						wear={weaponFinishes.wear}
					/>
				) : null}
			</ShelfLayout>
		</div>
	);
}
