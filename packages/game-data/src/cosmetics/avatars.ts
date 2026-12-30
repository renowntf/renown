// The pictures a merc can choose on their profile card instead of their Steam
// picture: the nine mercs, free. The site shows the real TF2 model in the
// merc's own pose, hat and paint (docs/internal/cosmetics.md, "Models, poses
// and animated avatars"). With none equipped the Steam picture shows.

import type { TfClassId } from "../live-match";
import { free, MASTERY_CLASSES } from "./builders";
import type { CosmeticItem } from "./types";

const PREFIX = "avatar-";

export const avatars: CosmeticItem[] = MASTERY_CLASSES.map(([id, label]) => ({
	blurb: `The ${label} as your profile picture, in your pose, hat and paint.`,
	classes: [id],
	id: `${PREFIX}${id}`,
	kind: "avatar",
	name: label,
	quality: "unique",
	source: free,
}));

/** The class an avatar item shows; undefined for any other id. */
export function avatarClassOf(id: string | undefined): TfClassId | undefined {
	return avatars.find((item) => item.id === id)?.classes?.[0] as
		| TfClassId
		| undefined;
}
