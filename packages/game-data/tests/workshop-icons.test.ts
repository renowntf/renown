import { describe, expect, test } from "bun:test";
import {
	closestClassIcon,
	withGiantIconsApart,
	withTf2ClassIcons,
} from "../src/workshop-icons";

describe("closestClassIcon", () => {
	test("keeps a picture TF2 has", () => {
		expect(closestClassIcon("heavy_champ_giant")).toBe("heavy_champ_giant");
		expect(closestClassIcon("Scout_Bat")).toBe("scout_bat");
	});

	test("takes the longest start of the name TF2 has", () => {
		expect(closestClassIcon("scout_conch_yoovy")).toBe("scout");
		expect(closestClassIcon("soldier_conch_spammer")).toBe("soldier_conch");
		expect(closestClassIcon("demoknight_persian_nys")).toBe("demoknight");
	});

	test("gives a giant the giant picture when there is one", () => {
		expect(closestClassIcon("pyro_phlog_giant")).toBe("pyro_giant");
		expect(closestClassIcon("medic_kritz", true)).toBe("medic_giant");
		expect(closestClassIcon("sniper_bow_giant")).toBe("sniper_bow");
	});

	test("finds the class anywhere in the name, or says nothing", () => {
		expect(closestClassIcon("chief_captain_soldier_blue_nys")).toBe("soldier");
		expect(closestClassIcon("faketank")).toBe("tank");
		expect(closestClassIcon("noicon")).toBeNull();
	});
});

describe("withTf2ClassIcons", () => {
	test("changes the picture and nothing else", () => {
		const before = `WaveSchedule
{
	Wave
	{
		TFBot { Class Scout ClassIcon scout_conch_yoovy } // ClassIcon scout_x
		TFBot
		{
			"ClassIcon"	"soldier_bison" // "quoted"
			Name "http://example \xe9 ClassIcon demo_x"
			Attributes AlwaysCrit
			Attributes MiniBoss
		}
		TFBot { ClassIcon heavy_champ_giant}
	}
}`;
		const { swaps, text } = withTf2ClassIcons(before);
		expect(swaps).toEqual([
			{ from: "scout_conch_yoovy", to: "scout" },
			{ from: "soldier_bison", to: "soldier_giant" },
		]);
		expect(text).toBe(
			before
				.replace("scout_conch_yoovy", "scout")
				.replace("soldier_bison", "soldier_giant")
		);
		expect(withTf2ClassIcons(text).text).toBe(text);
	});

	test("asks the robot's class or template when the name says nothing", () => {
		const { swaps } = withTf2ClassIcons(`WaveSchedule
{
	Templates
	{
		Pirate { Class Demoman ClassIcon demoknight }
		Pirate_Drunk { Template Pirate ClassIcon drunk }
	}
	TFBot { Class Heavyweapons ClassIcon mallet_lite Attributes MiniBoss }
	TFBot { Template T_TFBot_Soldier_Samurai ClassIcon noicon }
	TFBot { Template Pirate_Drunk ClassIcon red2_lite }
	TFBot { ClassIcon noicon }
}`);
		expect(swaps.map((swap) => swap.to)).toEqual([
			"demoknight",
			"heavy_giant",
			"soldier",
			"demoknight",
			null,
		]);
	});
});

describe("withGiantIconsApart", () => {
	test("gives a giant the giant picture when a normal robot of its wave shares its picture", () => {
		const before = `WaveSchedule
{
	Templates
	{
		BigDemo
		{
			Class Demoman
			ClassIcon demo
			Attributes MiniBoss
		}
	}
	Wave
	{
		WaveSpawn
		{
			TFBot { Class Demoman ClassIcon demo }
		}
		WaveSpawn
		{
			TFBot
			{
				Template BigDemo
			}
		}
		WaveSpawn
		{
			TFBot { Class Soldier ClassIcon soldier }
			TFBot { Class Soldier ClassIcon soldier Attributes MiniBoss }
		}
	}
}`;
		const { splits, text } = withGiantIconsApart(before);
		expect(splits).toEqual([
			{ from: "demo", to: "demo_giant", wave: 1 },
			{ from: "soldier", to: "soldier_giant", wave: 1 },
		]);
		expect(text).toBe(
			before
				.replace("\t\t\t\tTemplate BigDemo\n", "\t\t\t\tTemplate BigDemo\n\t\t\t\tClassIcon demo_giant\n")
				.replace(
					"ClassIcon soldier Attributes MiniBoss",
					"ClassIcon soldier_giant Attributes MiniBoss"
				)
		);
		expect(withGiantIconsApart(text)).toEqual({ splits: [], text });
	});

	test("falls back to the class's giant picture, or leaves the entry shared", () => {
		const { splits, text } = withGiantIconsApart(`WaveSchedule
{
	Wave
	{
		WaveSpawn
		{
			TFBot { Class Soldier ClassIcon soldier_crit }
			TFBot { Class Soldier ClassIcon soldier_crit Attributes MiniBoss }
			TFBot { Class Engineer }
			TFBot { Class Engineer Attributes MiniBoss }
		}
	}
}`);
		expect(splits).toEqual([
			{ from: "soldier_crit", to: "soldier_giant", wave: 1 },
			{ from: "engineer", to: null, wave: 1 },
		]);
		expect(text).toContain("ClassIcon soldier_giant Attributes MiniBoss");
		expect(text).toContain("TFBot { Class Engineer Attributes MiniBoss }");
	});

	test("knows the giants of TF2's own templates", () => {
		const { splits, text } = withGiantIconsApart(`WaveSchedule
{
	Wave
	{
		WaveSpawn { TFBot { Class Heavyweapons } }
		WaveSpawn { TFBot { Template T_TFBot_Giant_Heavyweapons ClassIcon heavy } }
		WaveSpawn { TFBot { Template T_TFBot_Giant_Heavyweapons } }
	}
}`);
		expect(splits).toEqual([{ from: "heavy", to: "heavy_giant", wave: 1 }]);
		expect(text).toContain("Template T_TFBot_Giant_Heavyweapons ClassIcon heavy_giant }");
		expect(text).toContain("{ Template T_TFBot_Giant_Heavyweapons } }");
	});

	test("leaves giants alone in another wave or in the support list", () => {
		const before = `WaveSchedule
{
	Wave
	{
		WaveSpawn { TFBot { Class Pyro ClassIcon pyro } }
		WaveSpawn { Support 1 TFBot { Class Pyro ClassIcon pyro Attributes MiniBoss } }
	}
	Wave
	{
		WaveSpawn { TFBot { Class Pyro ClassIcon pyro Attributes MiniBoss } }
	}
}`;
		expect(withGiantIconsApart(before)).toEqual({ splits: [], text: before });
	});

	test("runs after the missing pictures are swapped", () => {
		const { giants, text } = withTf2ClassIcons(`WaveSchedule
{
	Wave
	{
		WaveSpawn
		{
			TFBot { Class Scout ClassIcon scout_conch_yoovy }
			TFBot { Class Scout ClassIcon scout Attributes MiniBoss }
		}
	}
}`);
		expect(giants).toEqual([{ from: "scout", to: "scout_giant", wave: 1 }]);
		expect(text).toContain("ClassIcon scout }");
		expect(text).toContain("ClassIcon scout_giant Attributes MiniBoss");
	});
});
