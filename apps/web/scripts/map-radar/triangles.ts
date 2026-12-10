// Triangle geometry for the radar bake (bake.ts), seen from above: map
// triangles in Hammer units, z up.

export interface Triangle {
	ax: number;
	ay: number;
	az: number;
	bx: number;
	by: number;
	bz: number;
	cx: number;
	cy: number;
	cz: number;
	/** The upright part of the unit normal, signed. */
	up: number;
}

export function triangleAt(t: Float32Array, i: number): Triangle | null {
	const o = i * 9;
	const ax = t[o] as number;
	const ay = t[o + 1] as number;
	const az = t[o + 2] as number;
	const bx = t[o + 3] as number;
	const by = t[o + 4] as number;
	const bz = t[o + 5] as number;
	const cx = t[o + 6] as number;
	const cy = t[o + 7] as number;
	const cz = t[o + 8] as number;
	const ux = bx - ax;
	const uy = by - ay;
	const uz = bz - az;
	const vx = cx - ax;
	const vy = cy - ay;
	const vz = cz - az;
	const nx = uy * vz - uz * vy;
	const ny = uz * vx - ux * vz;
	const nz = ux * vy - uy * vx;
	const length = Math.hypot(nx, ny, nz);
	if (length === 0) {
		return null;
	}
	return { ax, ay, az, bx, by, bz, cx, cy, cz, up: nz / length };
}

/** Barycentric weights of (x, y) on the triangle seen from above, or null
 * when the point is outside it. */
export function weights(
	tri: Triangle,
	x: number,
	y: number
): [number, number] | null {
	const area =
		(tri.bx - tri.ax) * (tri.cy - tri.ay) -
		(tri.cx - tri.ax) * (tri.by - tri.ay);
	if (area === 0) {
		return null;
	}
	const u =
		((x - tri.ax) * (tri.cy - tri.ay) - (tri.cx - tri.ax) * (y - tri.ay)) /
		area;
	const v =
		((tri.bx - tri.ax) * (y - tri.ay) - (x - tri.ax) * (tri.by - tri.ay)) /
		area;
	return u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 ? [u, v] : null;
}

export function heightAt(tri: Triangle, u: number, v: number): number {
	return tri.az + u * (tri.bz - tri.az) + v * (tri.cz - tri.az);
}

/** Whether the triangle seen from above touches the square (2D separating
 * axes: the square's two, then the triangle's three edges). */
export function touchesSquare(
	tri: Triangle,
	minX: number,
	minY: number,
	size: number
): boolean {
	const xs = [tri.ax, tri.bx, tri.cx];
	const ys = [tri.ay, tri.by, tri.cy];
	if (
		Math.max(...xs) < minX ||
		Math.min(...xs) > minX + size ||
		Math.max(...ys) < minY ||
		Math.min(...ys) > minY + size
	) {
		return false;
	}
	const corners = [
		[minX, minY],
		[minX + size, minY],
		[minX, minY + size],
		[minX + size, minY + size],
	] as const;
	for (let e = 0; e < 3; e += 1) {
		const px = xs[e] as number;
		const py = ys[e] as number;
		const qx = xs[(e + 1) % 3] as number;
		const qy = ys[(e + 1) % 3] as number;
		const rx = xs[(e + 2) % 3] as number;
		const ry = ys[(e + 2) % 3] as number;
		// The edge's normal; the triangle's own third corner is on one side.
		const nx = qy - py;
		const ny = px - qx;
		const inside = Math.sign((rx - px) * nx + (ry - py) * ny);
		if (inside === 0) {
			continue;
		}
		const allOut = corners.every(
			([x, y]) => Math.sign((x - px) * nx + (y - py) * ny) === -inside
		);
		if (allOut) {
			return false;
		}
	}
	return true;
}

/** The lowest and highest point of the triangle over a square: its plane at
 * the square's corners, kept within the triangle's own heights. A wall
 * standing straight up has no plane over the square: all its height. */
export function heightsOver(
	tri: Triangle,
	minX: number,
	minY: number,
	size: number
): [number, number] {
	const low = Math.min(tri.az, tri.bz, tri.cz);
	const high = Math.max(tri.az, tri.bz, tri.cz);
	if (Math.abs(tri.up) < 0.05) {
		return [low, high];
	}
	const area =
		(tri.bx - tri.ax) * (tri.cy - tri.ay) -
		(tri.cx - tri.ax) * (tri.by - tri.ay);
	let lo = Number.POSITIVE_INFINITY;
	let hi = Number.NEGATIVE_INFINITY;
	for (const [x, y] of [
		[minX, minY],
		[minX + size, minY],
		[minX, minY + size],
		[minX + size, minY + size],
	] as const) {
		const u =
			((x - tri.ax) * (tri.cy - tri.ay) - (tri.cx - tri.ax) * (y - tri.ay)) /
			area;
		const v =
			((tri.bx - tri.ax) * (y - tri.ay) - (x - tri.ax) * (tri.by - tri.ay)) /
			area;
		const z = heightAt(tri, u, v);
		lo = Math.min(lo, z);
		hi = Math.max(hi, z);
	}
	return [Math.max(low, lo), Math.min(high, hi)];
}
