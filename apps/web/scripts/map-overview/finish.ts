// The second pass of a map's overview (scripts/map-overview/page.ts): the
// raw drawing from above shows everything the map file holds, so the places
// nobody plays in (cliffs, roofs, the dark hall around an indoor map, loose
// props) weigh as much as the play space, shadows hide whole rooms, and a
// cut wall leaves a hole. This pass makes it a map to read:
//
// - the floors a merc gets to keep their textures, with the shadows lifted;
// - an ink line runs around them, with a soft shade inside it, as the wall;
// - a hole left by a cut wall is filled with the same ink;
// - what lies around the play space stays as a dim, greyed hint for a short
//   way, then fades to nothing, so the picture sits on any backdrop.

// biome-ignore lint/performance/noNamespaceImport: three.js is used as its namespace, as in page.ts
import * as THREE from "three";

/** The cells a merc gets to, rows from the top. */
export interface Walked {
	columns: number;
	rows: number;
	walked: Float32Array;
}

/** Walls, cut walls and holes. */
const INK = new THREE.Color(0x1a_15_12);
/** Half the ink line's width, in pixels of the picture. */
const LINE = 2.2;
/** How far inside the line the wall's shade reaches, in pixels. */
const SHADE = 16;
/** How far around the play space the surroundings show, in HU. */
const AROUND_HU = 120;

/** A running box sum along one line of a grid: `count` cells from `start`, `step` apart. */
function sweep(
	from: Float32Array,
	to: Float32Array,
	line: { start: number; step: number; count: number },
	radius: number
): void {
	const size = radius * 2 + 1;
	let sum = 0;
	for (let i = -radius; i < line.count; i += 1) {
		const add = i + radius;
		const drop = i - radius - 1;
		if (add < line.count) {
			sum += from[line.start + add * line.step] as number;
		}
		if (drop >= 0) {
			sum -= from[line.start + drop * line.step] as number;
		}
		if (i >= 0) {
			to[line.start + i * line.step] = sum / size;
		}
	}
}

/** A box blur over a grid, `passes` times; outside the grid counts as 0. */
function blur(
	cells: Float32Array,
	columns: number,
	rows: number,
	radius: number,
	passes: number
): Float32Array {
	let from = cells;
	for (let pass = 0; pass < passes; pass += 1) {
		const across = new Float32Array(from.length);
		for (let r = 0; r < rows; r += 1) {
			sweep(
				from,
				across,
				{ count: columns, start: r * columns, step: 1 },
				radius
			);
		}
		const down = new Float32Array(from.length);
		for (let c = 0; c < columns; c += 1) {
			sweep(across, down, { count: rows, start: c, step: columns }, radius);
		}
		from = down;
	}
	return from;
}

/** The play space as two soft fields: its edge (0.5 on the line) and how
 * near it a spot outside is. */
function fieldOf(walked: Walked, cell: number): THREE.DataTexture {
	const { columns, rows } = walked;
	const edge = blur(walked.walked, columns, rows, 1, 2);
	const near = blur(
		walked.walked,
		columns,
		rows,
		Math.max(2, Math.round(AROUND_HU / cell)),
		3
	);
	const bytes = new Uint8Array(columns * rows * 2);
	for (let i = 0; i < columns * rows; i += 1) {
		bytes[i * 2] = Math.round((edge[i] as number) * 255);
		bytes[i * 2 + 1] = Math.round((near[i] as number) * 255);
	}
	const texture = new THREE.DataTexture(
		bytes,
		columns,
		rows,
		THREE.RGFormat,
		THREE.UnsignedByteType
	);
	texture.magFilter = THREE.LinearFilter;
	texture.minFilter = THREE.LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

const VERTEX = `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D shot;
uniform sampler2D field;
uniform vec3 ink;
uniform float line;
uniform float shade;

void main() {
	vec4 drawn = texture2D( shot, vUv );
	vec2 at = texture2D( field, vec2( vUv.x, 1.0 - vUv.y ) ).rg;
	// Pixels from the edge of the play space: over 0 is inside.
	float d = ( at.r - 0.5 ) / max( fwidth( at.r ), 0.0001 );
	float inside = clamp( d + 0.5, 0.0, 1.0 );

	// A hole (a cut wall, a pit) is ink.
	vec3 base = mix( ink, drawn.rgb, drawn.a );
	float grey = dot( base, vec3( 0.299, 0.587, 0.114 ) );

	// The play space: shadows lifted so no room is lost in the dark, and
	// the wall's shade along the line.
	vec3 lit = mix( base, pow( base, vec3( 0.7 ) ), 0.4 );
	lit = mix( vec3( dot( lit, vec3( 0.299, 0.587, 0.114 ) ) ), lit, 1.08 );
	lit *= 1.1 * mix( 0.7, 1.0, smoothstep( 0.0, shade, d ) );

	// Around it: a dim grey hint that fades out. A hole here is the wall
	// that was cut, so it stays ink.
	float around = smoothstep( 0.04, 0.4, at.g );
	vec3 dim = mix( ink, mix( vec3( grey ), base, 0.3 ) * 0.4, drawn.a );

	vec3 color = mix( dim, lit, inside );
	float alpha = mix( around, 1.0, inside );

	float stroke = 1.0 - smoothstep( line - 0.8, line + 0.8, abs( d ) );
	color = mix( color, ink, stroke );
	alpha = max( alpha, stroke );

	gl_FragColor = vec4( color * alpha, alpha );
}`;

/**
 * Draws the finished overview over the raw one on the renderer's canvas.
 * `cell` is the HU a cell of the walked grid covers.
 */
export function finish(
	renderer: THREE.WebGLRenderer,
	walked: Walked,
	cell: number
): void {
	const canvas = renderer.domElement;
	// A copy of the raw drawing: a canvas cannot be read while drawn to.
	const copy = document.createElement("canvas");
	copy.width = canvas.width;
	copy.height = canvas.height;
	const pen = copy.getContext("2d");
	if (!pen) {
		throw new Error("no 2D canvas for the overview's second pass");
	}
	pen.drawImage(canvas, 0, 0);
	const shot = new THREE.CanvasTexture(copy);
	shot.colorSpace = THREE.NoColorSpace;
	shot.generateMipmaps = false;
	shot.minFilter = THREE.LinearFilter;
	shot.magFilter = THREE.LinearFilter;
	const field = fieldOf(walked, cell);

	const material = new THREE.ShaderMaterial({
		blending: THREE.NoBlending,
		depthTest: false,
		depthWrite: false,
		fragmentShader: FRAGMENT,
		uniforms: {
			field: { value: field },
			ink: { value: new THREE.Vector3(INK.r, INK.g, INK.b) },
			line: { value: LINE },
			shade: { value: SHADE },
			shot: { value: shot },
		},
		vertexShader: VERTEX,
	});
	const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
	sheet.frustumCulled = false;
	const scene = new THREE.Scene();
	scene.add(sheet);

	const tone = renderer.toneMapping;
	renderer.toneMapping = THREE.NoToneMapping;
	renderer.setRenderTarget(null);
	renderer.clear();
	renderer.render(scene, new THREE.Camera());
	renderer.toneMapping = tone;

	sheet.geometry.dispose();
	material.dispose();
	shot.dispose();
	field.dispose();
}
