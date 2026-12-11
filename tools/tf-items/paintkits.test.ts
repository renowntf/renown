import { describe, expect, test } from "bun:test";

import { legacyPaintKits, paintKitNames } from "./paintkits";

const PROTO = `"lang"
{
"Language" "English"
"Tokens"
{
"9_0_field { field_number: 2 }" "Red Rock Roscoe"
"9_0_field { field_number: 4 }" "Not a name"
"9_14_field { field_number: 2 }"	"Night Owl"
"9_100_field { field_number: 2 }" "100: (Unused) Red Rock Roscoe"
"9_102_field { field_number: 2 }" "Wrapped Reviver Mk.II"
"9_103_field { field_number: 2 }" ""
"8_14_field { field_number: 2 }" "Another table"
}
}`;

describe("War paint names from the game files", () => {
	test("each war paint by its number, without the unused slots", () => {
		expect(paintKitNames(PROTO)).toEqual({
			"0": "Red Rock Roscoe",
			"14": "Night Owl",
			"102": "Wrapped Reviver Mk.II",
		});
	});

	test("older decorated weapons carry their war paint; war paint items do not count", () => {
		const items = {
			"205": { name: "Upgradeable TF_WEAPON_ROCKETLAUNCHER" },
			"15000": {
				item_class: "tf_weapon_sniperrifle",
				static_attrs: { paintkit_proto_def_index: "14" },
			},
			"16102": {
				item_class: "tool",
				static_attrs: { paintkit_proto_def_index: "102" },
			},
			default: { static_attrs: { paintkit_proto_def_index: "1" } },
		};
		expect(legacyPaintKits({ items, resolve: (item) => item })).toEqual({
			"15000": 14,
		});
	});
});
