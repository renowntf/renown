// The Spell Shard's shape and finish: a long six-sided crystal in the
// Halloween spells' green and purple (the shard art in public/assets/renown/
// items/spell-shard.webp), with a short point at its foot and a longer one,
// cut off-centre, on top. Every face is flat, so each one catches the light
// on its own as the crystal turns, and a thin lacquer and a rainbow film on
// the faces give the glint and the shift between green and purple.
//
// Built from numbers, not a model file, like the bar (bar-model.ts).

import type * as Three from "three";

/** The crystal's proportions, in scene units. Designer's dials. */
export const SHARD_SHAPE = {
	/** The point at the foot, under the lowest ring. */
	foot: 0.26,
	/** The waist's rings: their height, and their size against the body's. */
	rings: [
		{ scale: 0.84, twist: 0, y: -0.7 },
		{ scale: 1, twist: 0.1, y: -0.32 },
		{ scale: 1.03, twist: 0.02, y: 0.12 },
		{ scale: 0.95, twist: 0.14, y: 0.52 },
	],
	/** The six sides' distance from the middle, round the crystal, so it is
	 * not a perfect hexagon. */
	sides: [0.42, 0.36, 0.4, 0.44, 0.34, 0.38],
	/** Front to back against side to side: a crystal a little flattened. */
	squash: 0.78,
	/** The top point: its height over the top ring, and how far off the
	 * middle it leans, so the cut reads as broken off rather than turned. */
	tip: 0.62,
	tipLean: [0.1, 0.05],
} as const;

/** The colours, in the page's sRGB. Designer's dials. */
export const SHARD_LOOK = {
	/** The colour the faces reflect the room in: a pale green, so a face
	 * that flashes stays a green glint rather than going milky. */
	gleam: 0xc8_ff_dc,
	/** The light from inside: how much of each face's own colour it gives
	 * off, so the crystal glows as the art does and no side goes dull. */
	glow: 0.36,
	/** The body's green, a lighter green on the faces that lean to the
	 * light, and the purple the lower faces and every other side run into. */
	green: 0x05_b8_3c,
	greenLight: 0x3c_f0_7a,
	/** The rainbow film: how strong, and its thickness in nanometres. */
	iridescence: 0.55,
	iridescenceRange: [240, 480],
	purple: 0x8a_14_d8,
	/** How strongly the room shows in the faces. */
	reflection: 2.2,
	roughness: 0.05,
	/** The faces darken towards the foot and brighten towards the point. */
	shade: [0.62, 1.3],
} as const;

/** Each side's share of purple, round the crystal: two sides mostly purple,
 * the rest green with a touch of it. */
const SIDE_PURPLE = [0.05, 0.8, 0.25, 0.02, 0.95, 0.4] as const;

type Point = [number, number, number];

function ring(y: number, scale: number, twist: number): Point[] {
	const count = SHARD_SHAPE.sides.length;
	return SHARD_SHAPE.sides.map((reach, i) => {
		// A little turn per side so the faces are not all the same width, and
		// per ring, so the walls bend into more faces that catch the light.
		const angle =
			(i / count) * Math.PI * 2 + (i % 2 === 0 ? 0.08 : -0.05) + twist;
		return [
			Math.cos(angle) * reach * scale,
			y,
			Math.sin(angle) * reach * scale * SHARD_SHAPE.squash,
		];
	});
}

/** The item at an index the caller knows is in range. */
function item<T>(list: readonly T[], index: number): T {
	const one = list[index];
	if (one === undefined) {
		throw new RangeError(`No item at ${index}`);
	}
	return one;
}

function mix(
	THREE: typeof Three,
	from: number,
	to: number,
	share: number
): Three.Color {
	return new THREE.Color(from).lerp(new THREE.Color(to), share);
}

/**
 * The crystal's geometry, about 2.4 units tall and centred on its middle,
 * standing along y. Each face has its own corners, so the faces stay flat,
 * and its own colour.
 */
export function shardGeometry(THREE: typeof Three): Three.BufferGeometry {
	const { foot, rings, tip, tipLean } = SHARD_SHAPE;
	const levels = rings.map((one) => ring(one.y, one.scale, one.twist));
	const bottom: Point = [0, rings[0].y - foot, 0];
	const top: Point = [tipLean[0], (rings.at(-1)?.y ?? 0) + tip, tipLean[1]];
	const count = SHARD_SHAPE.sides.length;

	const positions: number[] = [];
	const colors: number[] = [];
	const [dark, light] = SHARD_LOOK.shade;
	const [, low] = bottom;
	const [, high] = top;
	// The corners are listed going round the face clockwise as seen from
	// outside; three.js wants them the other way round, so they go in reversed.
	function face(points: Point[], color: Three.Color) {
		for (const [x, y, z] of [...points].reverse()) {
			positions.push(x, y, z);
			const lift = dark + ((y - low) / (high - low)) * (light - dark);
			colors.push(color.r * lift, color.g * lift, color.b * lift);
		}
	}

	for (let side = 0; side < count; side += 1) {
		const next = (side + 1) % count;
		const purple = item(SIDE_PURPLE, side);
		// The foot's point: the deepest purple.
		face(
			[bottom, item(item(levels, 0), next), item(item(levels, 0), side)],
			mix(THREE, SHARD_LOOK.green, SHARD_LOOK.purple, 0.55 + purple * 0.45)
		);
		// The walls, purple fading out towards the top.
		for (let level = 0; level < levels.length - 1; level += 1) {
			const under = item(levels, level);
			const over = item(levels, level + 1);
			const share = purple * (1 - level / levels.length) + 0.12 * (1 - level);
			const color = mix(
				THREE,
				SHARD_LOOK.green,
				SHARD_LOOK.purple,
				Math.min(1, Math.max(0, share))
			);
			face([item(under, side), item(under, next), item(over, next)], color);
			face([item(under, side), item(over, next), item(over, side)], color);
		}
		// The top point: the lightest green, with a touch of the side's purple.
		face(
			[levels.at(-1)?.[side] ?? top, levels.at(-1)?.[next] ?? top, top],
			mix(THREE, SHARD_LOOK.greenLight, SHARD_LOOK.purple, purple * 0.4)
		);
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(positions, 3)
	);
	geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

/** The crystal's finish: a glossy, faceted gem with a rainbow film. */
export function shardMaterial(THREE: typeof Three): Three.MeshPhysicalMaterial {
	const material = new THREE.MeshPhysicalMaterial({
		clearcoat: 1,
		clearcoatRoughness: 0.04,
		envMapIntensity: SHARD_LOOK.reflection,
		flatShading: true,
		ior: 1.75,
		iridescence: SHARD_LOOK.iridescence,
		iridescenceIOR: 1.45,
		iridescenceThicknessRange: [...SHARD_LOOK.iridescenceRange],
		metalness: 0,
		roughness: SHARD_LOOK.roughness,
		specularColor: SHARD_LOOK.gleam,
		vertexColors: true,
	});
	// The inner light: each face gives off a share of its own colour.
	material.onBeforeCompile = (shader) => {
		shader.fragmentShader = shader.fragmentShader.replace(
			"#include <emissivemap_fragment>",
			`#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vColor.rgb * ${SHARD_LOOK.glow.toFixed(2)};`
		);
	};
	return material;
}
