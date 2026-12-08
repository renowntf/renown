// Body groups: the parts of a class model that come in more than one choice
// (TF2's bodygroups). tools/tf-loadout/pipeline.py names each part's group
// and choice in the GLB; merc-outfit.ts says which choice each item asks for.

type Object3D = import("three").Object3D;

/** Body group name to the choice to show, as the item catalog writes it. */
export type BodygroupChoices = Readonly<Record<string, number>>;

/**
 * Shows one choice of each of the merc's body groups: the one asked for,
 * else choice 0. The class models carry every choice (the Heavy's bare
 * hands and his gloved ones, the Engineer's hand and the Gunslinger), and
 * two drawn at once fight. Answers the parts it switched.
 */
export function showBodygroups(
	merc: Object3D,
	groups: BodygroupChoices = {}
): Object3D[] {
	const switched: Object3D[] = [];
	merc.traverse((child) => {
		const group = child.userData?.bodygroup;
		if (typeof group !== "string") {
			return;
		}
		const choice = Number(child.userData.choice ?? 0);
		const show = choice === (groups[group.toLowerCase()] ?? 0);
		if (child.visible !== show) {
			child.visible = show;
			switched.push(child);
		}
	});
	return switched;
}

/** What each item worn on a merc asks of its body groups, one entry per
 * wear. Kept beside the merc rather than in its userData, which three.js
 * copies as JSON when a model is cloned. */
const worn = new WeakMap<Object3D, Set<BodygroupChoices>>();

/** The choices every item still worn asks for: the highest when two items
 * set one group. */
function wornChoices(merc: Object3D): Record<string, number> {
	const chosen: Record<string, number> = {};
	for (const groups of worn.get(merc) ?? []) {
		for (const [group, choice] of Object.entries(groups)) {
			chosen[group] = Math.max(chosen[group] ?? 0, choice);
		}
	}
	return chosen;
}

/**
 * Puts one item's body group choices on the merc, on top of what the items
 * already worn ask for. Call it only once the item is on the merc: a model
 * that never loaded must not hide the hair or the head it was meant to
 * cover. Answers how to take them off again; each group then shows what the
 * items still worn ask for, so a group two items hide stays hidden until
 * both are off. Taking off twice changes nothing.
 */
export function wearBodygroups(
	merc: Object3D,
	groups: BodygroupChoices
): () => void {
	const asked = Object.fromEntries(
		Object.entries(groups).filter(([, choice]) => choice > 0)
	);
	if (Object.keys(asked).length === 0) {
		return () => undefined;
	}
	let wearing = worn.get(merc);
	if (!wearing) {
		wearing = new Set();
		worn.set(merc, wearing);
	}
	wearing.add(asked);
	showBodygroups(merc, wornChoices(merc));
	return () => {
		if (wearing.delete(asked)) {
			showBodygroups(merc, wornChoices(merc));
		}
	};
}
