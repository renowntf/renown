// The last pass of a map's overview (scripts/map-overview/page.ts). The
// drawing from above shows everything the map file holds, evenly lit, so
// nothing stands up from the floor and the places nobody plays in (cliffs,
// roofs, loose props) weigh as much as the play space. This pass makes it a
// map to read, from the drawing and the height of every pixel of it:
//
// - one sun from the top left casts a shadow from every wall, crate and
//   ledge, and a soft shade sits at their feet, so heights read at a glance;
// - a thin line runs along the foot of what stands up;
// - a hole left by a cut wall is filled with the wall colour;
// - what is not walked on (buildings, cliffs, rocks) is dimmed, so the play
//   space is the bright part;
// - past the play space the surroundings show for a short way, then fade to
//   nothing, so the picture sits on any backdrop.

// biome-ignore lint/performance/noNamespaceImport: three.js is used as its namespace, as in page.ts
import * as THREE from "three";
import { distances } from "../map-radar/far";

/** The cells a merc gets to, rows from the top. */
export interface Walked {
	columns: number;
	rows: number;
	walked: Float32Array;
}

/** What the pass works from. */
export interface Drawn {
	/** HU a cell of the walked grid covers. */
	cell: number;
	/** The height of each pixel, as page.ts packs it. */
	heights: THREE.Texture;
	/** The height of 0 in `heights`, in HU, and how far up 1 is. */
	low: number;
	pixelsPerHu: number;
	span: number;
	walked: Walked;
}

/** The way to the sun, in the map's own axes (x east, y north, z up): from
 * the top left of the picture, about 55 degrees up. */
export const SUN: readonly [number, number, number] = [-0.41, 0.4, 0.82];
/** How far a shadow reaches, in HU: a wall is cut at 144, and a tower
 * outside must not put the play space in the dark. */
const REACH_HU = 140;
/** A hole (a cut wall, a pit): page.ts CAP. */
const HOLE = new THREE.Color(0x3a_33_2e);
/** A patch nobody walks on smaller than this, in HU across, is a prop in
 * the play space and stays as bright as the floor around it. */
const PROP_HU = 56;
/** The widest gap in the play space's outline that still counts as inside
 * it (a building between two streets), in HU. */
const GAP_HU = 170;
/** How far past the play space the surroundings are shown in full, and
 * where they are gone, in HU. The radar patch keeps a margin wider than
 * this (map-radar/bake.ts MARGIN_HU). */
const AROUND_HU = 36;
const GONE_HU = 96;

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

/** The cells joined to `starts` through cells that `open` lets through. */
function joined(
	starts: number[],
	open: (index: number) => boolean,
	columns: number,
	rows: number
): Uint8Array {
	const seen = new Uint8Array(columns * rows);
	const queue = starts.filter((start) => open(start));
	for (const start of queue) {
		seen[start] = 1;
	}
	// The queue grows as it is walked: for...of reads its length each step.
	for (const cell of queue) {
		const c = cell % columns;
		const beside = [
			c > 0 ? cell - 1 : -1,
			c + 1 < columns ? cell + 1 : -1,
			cell - columns,
			cell + columns,
		];
		for (const next of beside) {
			if (next >= 0 && next < seen.length && !seen[next] && open(next)) {
				seen[next] = 1;
				queue.push(next);
			}
		}
	}
	return seen;
}

/** The play space with the props in it counted in: 1 where a merc walks,
 * and on each patch nobody walks on that is under PROP_HU across. */
function playSpace(walked: Walked, cell: number): Float32Array {
	const { columns, rows } = walked;
	const play = walked.walked.slice();
	const most = (PROP_HU / cell) ** 2;
	const done = new Uint8Array(play.length);
	for (let start = 0; start < play.length; start += 1) {
		if (play[start] || done[start]) {
			continue;
		}
		const patch = joined(
			[start],
			(i) => !(walked.walked[i] || done[i]),
			columns,
			rows
		);
		const cells: number[] = [];
		for (let i = 0; i < patch.length; i += 1) {
			if (patch[i]) {
				done[i] = 1;
				cells.push(i);
			}
		}
		if (cells.length < most) {
			for (const i of cells) {
				play[i] = 1;
			}
		}
	}
	return play;
}

/** How much of each cell shows, 0 to 1: all of the play space and of what
 * it closes in, and the surroundings fading out past it. */
function shownCells(walked: Walked, cell: number): Float32Array {
	const gap = GAP_HU / cell;
	const pad = Math.ceil(gap) + 2;
	const columns = walked.columns + pad * 2;
	const rows = walked.rows + pad * 2;
	// The grid with room around it, so the outside is one piece.
	const inGrid = (i: number) => {
		const c = (i % columns) - pad;
		const r = Math.floor(i / columns) - pad;
		return c >= 0 && r >= 0 && c < walked.columns && r < walked.rows
			? r * walked.columns + c
			: -1;
	};
	const toPlay = distances(
		(i) => {
			const cellOf = inGrid(i);
			return cellOf >= 0 && (walked.walked[cellOf] as number) > 0;
		},
		columns,
		rows
	);
	// Outside: far from the play space, and joined to the picture's edge.
	const outside = joined(
		[0],
		(i) => (toPlay[i] as number) > gap,
		columns,
		rows
	);
	const toOutside = distances((i) => outside[i] === 1, columns, rows);
	const shown = new Float32Array(walked.columns * walked.rows);
	const full = gap - AROUND_HU / cell;
	const gone = gap - GONE_HU / cell;
	for (let i = 0; i < toOutside.length; i += 1) {
		const cellOf = inGrid(i);
		if (cellOf >= 0) {
			const t = ((toOutside[i] as number) - gone) / (full - gone);
			shown[cellOf] = Math.min(1, Math.max(0, t));
		}
	}
	return shown;
}

/** Two soft fields over the picture: the play space, and how much shows. */
function fieldOf(walked: Walked, cell: number): THREE.DataTexture {
	const { columns, rows } = walked;
	const play = blur(playSpace(walked, cell), columns, rows, 1, 2);
	const shown = blur(shownCells(walked, cell), columns, rows, 1, 1);
	const bytes = new Uint8Array(columns * rows * 2);
	for (let i = 0; i < columns * rows; i += 1) {
		bytes[i * 2] = Math.round((play[i] as number) * 255);
		bytes[i * 2 + 1] = Math.round((shown[i] as number) * 255);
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
uniform sampler2D heights;
uniform sampler2D field;
uniform vec3 hole;
/** One pixel, in the picture's 0 to 1. */
uniform vec2 pixel;
uniform float pixelsPerHu;
uniform float low;
uniform float span;
/** The way to the sun across the picture, and how fast its light climbs. */
uniform vec2 sunward;
uniform float climb;
uniform float reach;

const vec3 GREY = vec3( 0.299, 0.587, 0.114 );

float heightAt( vec2 at ) {
	vec4 bytes = texture2D( heights, at );
	return ( bytes.r + bytes.g / 255.0 ) * span + low;
}

void main() {
	vec4 drawn = texture2D( shot, vUv );
	vec2 at = texture2D( field, vec2( vUv.x, 1.0 - vUv.y ) ).rg;
	float h = heightAt( vUv );
	vec2 hu = pixel * pixelsPerHu;

	// The sun: is anything on the way to it higher than its light there?
	float sun = 1.0;
	for ( int i = 0; i < 56; i += 1 ) {
		float t = reach * ( float( i ) + 0.6 ) / 56.0;
		float clear = h + 3.0 + t * climb - heightAt( vUv + sunward * t * hu );
		sun = min( sun, clamp( 0.5 + 5.0 * clear / ( t + 6.0 ), 0.0, 1.0 ) );
	}

	// The shade at the foot of what stands up, and a line along it.
	float shade = 0.0;
	float rise = 0.0;
	for ( int i = 0; i < 8; i += 1 ) {
		float turn = float( i ) * 0.7853982;
		vec2 way = vec2( cos( turn ), sin( turn ) );
		shade += clamp( ( heightAt( vUv + way * 9.0 * hu ) - h - 4.0 ) / 20.0, 0.0, 1.0 );
		shade += clamp( ( heightAt( vUv + way * 26.0 * hu ) - h - 8.0 ) / 56.0, 0.0, 1.0 );
		rise = max( rise, heightAt( vUv + way * pixel * 1.2 ) - h );
	}
	shade /= 16.0;
	float line = smoothstep( 20.0, 60.0, rise );

	vec3 color = drawn.rgb;
	color *= mix( vec3( 0.6, 0.62, 0.72 ), vec3( 1.0 ), sun );
	color *= 1.0 - 0.5 * shade;
	color *= 1.0 - 0.45 * line;
	// White tiles and bleached rock are held back: the players' marks go
	// on top of this.
	float bright = dot( color, GREY );
	color *= min( 1.0, ( 0.56 + ( bright - 0.56 ) * 0.32 ) / max( bright, 0.001 ) );
	// A little more colour than the textures have on their own.
	color = mix( vec3( dot( color, GREY ) ), color, 1.12 );
	color = mix( hole, color, drawn.a );

	// What nobody walks on stands back.
	float play = smoothstep( 0.2, 0.7, at.r );
	vec3 back = mix( vec3( dot( color, GREY ) ), color, 0.75 ) * 0.62;
	color = mix( back, color, play );

	float alpha = at.g;
	gl_FragColor = vec4( color * alpha, alpha );
}`;

/** Draws the finished overview over the raw one on the renderer's canvas. */
export function finish(renderer: THREE.WebGLRenderer, drawn: Drawn): void {
	const canvas = renderer.domElement;
	// A copy of the raw drawing: a canvas cannot be read while drawn to.
	const copy = document.createElement("canvas");
	copy.width = canvas.width;
	copy.height = canvas.height;
	const pen = copy.getContext("2d");
	if (!pen) {
		throw new Error("no 2D canvas for the overview's last pass");
	}
	pen.drawImage(canvas, 0, 0);
	const shot = new THREE.CanvasTexture(copy);
	shot.colorSpace = THREE.NoColorSpace;
	shot.generateMipmaps = false;
	shot.minFilter = THREE.LinearFilter;
	shot.magFilter = THREE.LinearFilter;
	const field = fieldOf(drawn.walked, drawn.cell);
	const across = Math.hypot(SUN[0], SUN[1]);

	const material = new THREE.ShaderMaterial({
		blending: THREE.NoBlending,
		depthTest: false,
		depthWrite: false,
		fragmentShader: FRAGMENT,
		uniforms: {
			climb: { value: SUN[2] / across },
			field: { value: field },
			heights: { value: drawn.heights },
			hole: { value: new THREE.Vector3(HOLE.r, HOLE.g, HOLE.b) },
			low: { value: drawn.low },
			pixel: { value: new THREE.Vector2(1 / canvas.width, 1 / canvas.height) },
			pixelsPerHu: { value: drawn.pixelsPerHu },
			reach: { value: REACH_HU },
			shot: { value: shot },
			span: { value: drawn.span },
			sunward: { value: new THREE.Vector2(SUN[0] / across, SUN[1] / across) },
		},
		vertexShader: VERTEX,
	});
	const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
	sheet.frustumCulled = false;
	const scene = new THREE.Scene();
	scene.add(sheet);

	renderer.setRenderTarget(null);
	renderer.clear();
	renderer.render(scene, new THREE.Camera());

	sheet.geometry.dispose();
	material.dispose();
	shot.dispose();
	field.dispose();
}
