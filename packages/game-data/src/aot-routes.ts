// AOT routes: normal TF2 maps that the AOT plugin turns into Mann vs.
// Machine, each with its population file from the AOT repository.

export interface AotRouteDefinition {
	description: string;
	id: string;
	label: string;
	mapId: string;
	objective: string;
	popfile: string;
	sourceUrl: string;
	waves: number;
}

const AOT_POPFILE_REPOSITORY =
	"https://github.com/AttackOnTeufort/AOT/blob/master/aot/assets/_popfiles/output";

/** A route with the link to its population file in the AOT repository. */
function aotRoute({
	waves,
	...route
}: Omit<AotRouteDefinition, "sourceUrl">): AotRouteDefinition {
	return {
		...route,
		sourceUrl: `${AOT_POPFILE_REPOSITORY}/${route.popfile}.pop`,
		waves,
	};
}

export const AOT_ROUTES: readonly AotRouteDefinition[] = [
	aotRoute({
		description:
			"Control-point breach route with a heavy final push through Badlands.",
		id: "badlands-machine-massacre",
		label: "Machine Massacre",
		mapId: "cp_badlands",
		objective: "Hold the control points through the breach",
		popfile: "cp_badlands_adv_machine_massacre",
		waves: 7,
	}),
	aotRoute({
		description:
			"Foundry control-point defense with a hard armored wave at the end.",
		id: "foundry-bone-shaker",
		label: "Bone Shaker",
		mapId: "cp_foundry",
		objective: "Keep the Foundry line from collapsing",
		popfile: "cp_foundry_adv_bone_shaker",
		waves: 8,
	}),
	aotRoute({
		description:
			"Viaduct point pressure turned into a long-form robot survival run.",
		id: "viaduct-cataclysm",
		label: "Cataclysm",
		mapId: "koth_viaduct",
		objective: "Own the point while the invasion escalates",
		popfile: "koth_viaduct_exp_cataclysm",
		waves: 7,
	}),
	aotRoute({
		description:
			"Payload-route invasion built for moving fights and split defenses.",
		id: "upward-big-apple-barricade",
		label: "Big Apple Barricade",
		mapId: "pl_upward",
		objective: "Stop the payload route from being overrun",
		popfile: "pl_upward_int_big_apple_barricade",
		waves: 6,
	}),
	aotRoute({
		description:
			"Two-fort crossfire with escalating robot lanes and no safe intel room.",
		id: "twofort-overclock",
		label: "Overclock",
		mapId: "ctf_2fort",
		objective: "Break the two-fort crossfire before the core falls",
		popfile: "ctf_2fort_adv_overclock",
		waves: 6,
	}),
];
