// Body groups: the parts of a class model that come in more than one choice
// (TF2's bodygroups). tools/tf-loadout/pipeline.py names each part's group
// and choice in the GLB; merc-dress.ts says which choice a loadout asks for.

type Object3D = import("three").Object3D;

/**
 * Shows one choice of each of the merc's body groups: the one asked for,
 * else choice 0. The class models carry every choice (the Heavy's bare
 * hands and his gloved ones, the Engineer's hand and the Gunslinger), and
 * two drawn at once fight. Answers the parts it switched.
 */
export function showBodygroups(
	merc: Object3D,
	groups: Record<string, number> = {}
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
