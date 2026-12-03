// Each map's own lettering, for the title and headings on its profile page. The seven
// stock maps follow Valve's own art for them: Coal Town's "Greetings from"
// postcard is wide western wood type, Mannworks' poster a boxed geometric
// Mann Co. sign, Decoy's a hand-painted propaganda board, Bigrock's Mecha
// Update a kaiju film poster, Ghost Town's "Wave 666" a Halloween bill.
// Valve's Two Cities page is not public, so Mannhattan and Rottenburg take
// their setting: art deco New York, an old German village. Workshop maps
// follow the logo on their own Workshop picture.
//
// All are open-licence Google fonts, served by Next from this site and only
// downloaded on the page that draws them.

import {
	Alfa_Slab_One,
	Anton,
	Audiowide,
	Bevan,
	Black_Ops_One,
	Bungee,
	Cinzel_Decorative,
	Creepster,
	Holtwood_One_SC,
	League_Spartan,
	Limelight,
	Luckiest_Guy,
	Monoton,
	Nosifer,
	Orbitron,
	Patrick_Hand_SC,
	Permanent_Marker,
	Pirata_One,
	Russo_One,
	Rye,
	Saira_Stencil,
	Sancreek,
	Ultra,
} from "next/font/google";

// next/font reads these options at build time, so each call spells them out.
const holtwood = Holtwood_One_SC({
	display: "swap",
	preload: false,
	weight: "400",
});
const spartan = League_Spartan({
	display: "swap",
	preload: false,
	weight: ["700", "800"],
});
const patrick = Patrick_Hand_SC({
	display: "swap",
	preload: false,
	weight: "400",
});
const anton = Anton({ display: "swap", preload: false, weight: "400" });
const creepster = Creepster({ display: "swap", preload: false, weight: "400" });
const limelight = Limelight({ display: "swap", preload: false, weight: "400" });
const pirata = Pirata_One({ display: "swap", preload: false, weight: "400" });
const orbitron = Orbitron({
	display: "swap",
	preload: false,
	weight: ["700", "900"],
});
const rye = Rye({ display: "swap", preload: false, weight: "400" });
const luckiest = Luckiest_Guy({
	display: "swap",
	preload: false,
	weight: "400",
});
const bungee = Bungee({ display: "swap", preload: false, weight: "400" });
const cinzel = Cinzel_Decorative({
	display: "swap",
	preload: false,
	weight: ["700", "900"],
});
const alfa = Alfa_Slab_One({ display: "swap", preload: false, weight: "400" });
const saira = Saira_Stencil({ display: "swap", preload: false, weight: "800" });
const russo = Russo_One({ display: "swap", preload: false, weight: "400" });
const monoton = Monoton({ display: "swap", preload: false, weight: "400" });
const blackOps = Black_Ops_One({
	display: "swap",
	preload: false,
	weight: "400",
});
const sancreek = Sancreek({ display: "swap", preload: false, weight: "400" });
const audiowide = Audiowide({ display: "swap", preload: false, weight: "400" });
const bevan = Bevan({ display: "swap", preload: false, weight: "400" });
const nosifer = Nosifer({ display: "swap", preload: false, weight: "400" });
const marker = Permanent_Marker({
	display: "swap",
	preload: false,
	weight: "400",
});
const ultra = Ultra({ display: "swap", preload: false, weight: "400" });

interface MapFont {
	font: { style: { fontFamily: string } };
	/** How big the face is drawn next to TF2 Build, so wide faces still fit
	 *  a long name on one line. */
	scale: number;
}

const MAP_FONTS: Readonly<Record<string, MapFont>> = {
	mvm_bigrock: { font: anton, scale: 1.12 },
	mvm_coaltown: { font: holtwood, scale: 0.62 },
	mvm_decoy: { font: patrick, scale: 1.25 },
	mvm_ghost_town: { font: creepster, scale: 1.1 },
	mvm_mannhattan: { font: limelight, scale: 0.74 },
	mvm_mannworks: { font: spartan, scale: 0.62 },
	mvm_rottenburg: { font: pirata, scale: 1.02 },
	// Workshop maps, after the logo on their Workshop picture.
	mvm_area_52_rc4: { font: orbitron, scale: 0.72 },
	mvm_badwater_final: { font: rye, scale: 0.8 },
	mvm_coastrock_rc3: { font: luckiest, scale: 0.9 },
	mvm_downtown_final4b: { font: bungee, scale: 0.72 },
	mvm_giza_b7: { font: cinzel, scale: 0.8 },
	mvm_intersection: { font: alfa, scale: 0.78 },
	mvm_isolation_rc3: { font: saira, scale: 0.9 },
	mvm_meltdown_rc7: { font: russo, scale: 0.82 },
	mvm_metro_rc4: { font: monoton, scale: 0.72 },
	mvm_newnormandy: { font: blackOps, scale: 0.78 },
	mvm_sequoia_rc8: { font: sancreek, scale: 0.9 },
	mvm_spacepost_rc1b: { font: audiowide, scale: 0.72 },
	mvm_underground_rc4: { font: bevan, scale: 0.76 },
	mvm_underworld_rc3: { font: nosifer, scale: 0.52 },
	mvm_waterfront_rc4: { font: marker, scale: 0.88 },
	mvm_yucatan_rc4: { font: ultra, scale: 0.68 },
};

/** The CSS font stack for a map's lettering, falling back to TF2's own, and
 *  how big to draw it. */
export function mapFont(mapId: string): { family: string; scale: number } {
	const entry = MAP_FONTS[mapId];
	return entry
		? {
				family: `${entry.font.style.fontFamily}, var(--rn-display)`,
				scale: entry.scale,
			}
		: { family: "var(--rn-display)", scale: 1 };
}
