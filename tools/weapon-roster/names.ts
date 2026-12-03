// A weapon's id and the short name titles use.

/** The id a weapon goes by on the site: "baby-faces-blaster". */
export function kebab(name: string): string {
	return name
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/['.!]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

// The name a title uses when the item's own name is a mouthful: "Kunai
// Master", not "Conniver's Kunai Master".
const SHORT_NAMES: Readonly<Record<string, string>> = {
	"Ali Baba's Wee Booties": "Booties",
	"Baby Face's Blaster": "Baby Face",
	"Bonk! Atomic Punch": "Bonk",
	"Buffalo Steak Sandvich": "Steak",
	"Chargin' Targe": "Targe",
	"Cleaner's Carbine": "Carbine",
	"Conniver's Kunai": "Kunai",
	"Cow Mangler 5000": "Cow Mangler",
	"Crusader's Crossbow": "Crossbow",
	"Darwin's Danger Shield": "Danger Shield",
	"Gloves of Running Urgently": "G.R.U.",
	"Hitman's Heatmaker": "Heatmaker",
	"Killing Gloves of Boxing": "K.G.B.",
	"Pomson 6000": "Pomson",
	"Pretty Boy's Pocket Pistol": "Pocket Pistol",
	"Quickiebomb Launcher": "Quickiebomb",
	"Scotsman's Skullcutter": "Skullcutter",
	"Sharpened Volcano Fragment": "Volcano Fragment",
	"Tribalman's Shiv": "Shiv",
	"Your Eternal Reward": "Eternal Reward",
};

export function shortName(name: string): string {
	return SHORT_NAMES[name] ?? name;
}
