// The Australium bar's shape: TF2's gold ingot (the TF2 Wiki's Australium
// Bar), a long block a little narrower on top than at its foot, every edge
// rounded off, with the Renown Rosette stamped in the top face.
//
// Built from numbers, not a model file: a rounded rectangle pushed up into a
// block, then drawn in towards the top. The top face's texture coordinates
// span the face, so the stamp (logo-stamp.ts) lands on it unstretched.

import type * as Three from "three";

/** The bar's proportions, in scene units. Designer's dials. */
export const BAR_SHAPE = {
	/** The rounded edge round the top and the foot. */
	bevel: 0.045,
	bevelSegments: 4,
	/** The rounding of the four upright corners, seen from above. */
	corner: 0.06,
	/** Foot to top face. */
	height: 0.46,
	/** Along the bar. */
	length: 3,
	/** How much the top is drawn in, as a share of the foot (TF2's is slight). */
	taper: 0.07,
	/** Across the bar, at its foot. */
	width: 1.12,
} as const;

/** The top face, in pixels for the stamp canvas: same proportions as the gold. */
export function stampSize(longSide: number): [number, number] {
	const ratio = BAR_SHAPE.width / BAR_SHAPE.length;
	return [longSide, Math.round(longSide * ratio)];
}

function footprint(THREE: typeof Three): Three.Shape {
	const { corner } = BAR_SHAPE;
	const halfL = BAR_SHAPE.length / 2 - BAR_SHAPE.bevel;
	const halfW = BAR_SHAPE.width / 2 - BAR_SHAPE.bevel;
	const shape = new THREE.Shape();
	shape.moveTo(-halfL + corner, -halfW);
	shape.lineTo(halfL - corner, -halfW);
	shape.quadraticCurveTo(halfL, -halfW, halfL, -halfW + corner);
	shape.lineTo(halfL, halfW - corner);
	shape.quadraticCurveTo(halfL, halfW, halfL - corner, halfW);
	shape.lineTo(-halfL + corner, halfW);
	shape.quadraticCurveTo(-halfL, halfW, -halfL, halfW - corner);
	shape.lineTo(-halfL, -halfW + corner);
	shape.quadraticCurveTo(-halfL, -halfW, -halfL + corner, -halfW);
	return shape;
}

/**
 * The bar's geometry, standing on y = 0 and centred on x and z, its length
 * along x. Texture coordinates are a plan view, so the top face's run 0 to 1
 * across it; the sides sit at the very edge of the stamp, where it is plain.
 */
export function barGeometry(THREE: typeof Three): Three.BufferGeometry {
	const { bevel, height, taper } = BAR_SHAPE;
	const geometry = new THREE.ExtrudeGeometry(footprint(THREE), {
		bevelEnabled: true,
		bevelSegments: BAR_SHAPE.bevelSegments,
		bevelSize: bevel,
		bevelThickness: bevel,
		curveSegments: 6,
		depth: height - bevel * 2,
	});
	// Stand it up: the push becomes the height.
	geometry.rotateX(-Math.PI / 2);
	geometry.translate(0, bevel, 0);

	const position = geometry.getAttribute("position");
	const uv = geometry.getAttribute("uv");
	const halfL = BAR_SHAPE.length / 2;
	const halfW = BAR_SHAPE.width / 2;
	for (let i = 0; i < position.count; i += 1) {
		const y = position.getY(i);
		// Drawn in towards the top: the foot is full size, the top `taper` less.
		const pull = 1 - taper * Math.min(1, Math.max(0, y / height));
		const x = position.getX(i) * pull;
		const z = position.getZ(i) * pull;
		position.setXYZ(i, x, y, z);
		// The plan view, scaled to the top face so it fills the stamp. The
		// far side (negative z) is the top of the picture.
		const topL = halfL * (1 - taper);
		const topW = halfW * (1 - taper);
		uv.setXY(i, (x + topL) / (topL * 2), (topW - z) / (topW * 2));
	}
	position.needsUpdate = true;
	uv.needsUpdate = true;
	geometry.computeVertexNormals();
	return geometry;
}
