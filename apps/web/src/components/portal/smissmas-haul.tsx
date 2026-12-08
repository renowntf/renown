// The art of the Smissmas banner on the event tab: TF2's own Smissmas items,
// each the icon the game draws in the backpack (extracted from the game's
// item files into public/assets/renown). A Festive Rocket Launcher, Gift
// Wrap, the Candy Cane, the Ornament Armament and A Rather Festive Tree.
// Where each one lies is in styles/smissmas/board-haul.css.

const BACKPACK = "/assets/renown/tf/icons/backpack";
const COSMETICS = "/assets/renown/cosmetics";

const HAUL = [
	{
		id: "launcher",
		size: 256,
		src: `${COSMETICS}/festive/festive-rocket-launcher.webp`,
	},
	{
		id: "tree",
		size: 192,
		src: `${BACKPACK}/player/items/all_class/oh_xmas_tree.webp`,
	},
	{
		id: "wrap",
		size: 256,
		src: `${COSMETICS}/tools/gift-wrap.webp`,
	},
	{
		id: "ornaments",
		size: 192,
		src: `${BACKPACK}/player/items/soldier/xms_soldier_ornaments.webp`,
	},
	{
		id: "cane",
		size: 192,
		src: `${BACKPACK}/workshop/weapons/c_models/c_candy_cane/c_candy_cane.webp`,
	},
] as const;

export function SmissmasHaul() {
	return (
		<div aria-hidden="true" className="xm-board__haul">
			{HAUL.map((item) => (
				// biome-ignore lint/performance/noImgElement: TF2's backpack icon, drawn at its own size
				<img
					alt=""
					data-item={item.id}
					decoding="async"
					draggable={false}
					height={item.size}
					key={item.id}
					src={item.src}
					width={item.size}
				/>
			))}
		</div>
	);
}
