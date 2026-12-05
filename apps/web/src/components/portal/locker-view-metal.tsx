// Metal as TF2's own icons: Refined, Reclaimed and Scrap. The split, the
// names and the words live once in cosmetics/types.ts.

import { formatMetal, metalParts } from "../cosmetics/types";
import { TfMetal } from "../tf-backpack-art";

/** 13 Scrap is one of each unit: every unit's name in TF2's order. */
const METAL_UNITS = metalParts(9 + 3 + 1);

/** Every unit, zeros too, for a balance. */
function balanceParts(scrap: number) {
	const held = metalParts(scrap);
	return METAL_UNITS.map(
		(unit) =>
			held.find((part) => part.kind === unit.kind) ?? { ...unit, count: 0 }
	);
}

/** Metal as TF2's icons: Refined, Reclaimed and Scrap with their counts. */
export function MetalBars({
	all = false,
	scrap,
	size = "sm",
}: {
	/** Show every unit, zeros too (a balance), not just the ones in a price. */
	all?: boolean;
	scrap: number;
	size?: "sm" | "lg";
}) {
	const whole = Math.max(0, Math.round(scrap));
	const parts = all ? balanceParts(whole) : metalParts(whole);
	return (
		<span
			aria-label={formatMetal(whole)}
			className={`lk-metal lk-metal--${size}`}
			role="img"
		>
			{parts.map((part) => (
				<span
					className="lk-metal__part"
					data-zero={part.count === 0}
					key={part.kind}
					title={part.name}
				>
					<TfMetal className="lk-ingot" kind={part.kind} />
					<b>{part.count}</b>
					{size === "lg" ? <small>{part.name}</small> : null}
				</span>
			))}
		</span>
	);
}
