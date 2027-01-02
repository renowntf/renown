// Writes a map the way Hammer saves one (.vmf), for the compile tools.
// https://developer.valvesoftware.com/wiki/VMF_(Valve_Map_Format)

import {
	type Displacement,
	type Face,
	normalOf,
	type Solid,
	textureAxes,
	type Vec,
} from "./solids";

export interface Entity {
	keys: Readonly<Record<string, number | string>>;
	/** What it sets off: its output, then "target,input,value,delay,times". */
	outputs?: readonly (readonly [string, string])[];
	solids?: Solid[];
}

export interface OwnMap {
	entities: Entity[];
	name: string;
	world: Entity & { solids: Solid[] };
}

const num = (value: number): string => String(Number(value.toFixed(4)));
const vec = (v: Vec): string => v.map(num).join(" ");

class Writer {
	private readonly lines: string[] = [];
	private depth = 0;
	private id = 0;

	nextId(): number {
		this.id += 1;
		return this.id;
	}

	key(name: string, value: number | string): void {
		const text = String(value);
		if (text.includes('"') || text.includes("\n")) {
			throw new Error(`${name} cannot hold ${text}`);
		}
		this.lines.push(`${"\t".repeat(this.depth)}"${name}" "${text}"`);
	}

	block(name: string, body: () => void): void {
		const tabs = "\t".repeat(this.depth);
		this.lines.push(`${tabs}${name}`, `${tabs}{`);
		this.depth += 1;
		body();
		this.depth -= 1;
		this.lines.push(`${tabs}}`);
	}

	toString(): string {
		return `${this.lines.join("\n")}\n`;
	}
}

function writeDisplacement(out: Writer, shape: Displacement): void {
	const rows = (name: string, lines: readonly string[]) =>
		out.block(name, () => {
			for (const [row, line] of lines.entries()) {
				out.key(`row${row}`, line);
			}
		});
	const size = shape.heights.length;
	const same = (value: string, count: number, lines: number): string[] =>
		new Array<string>(lines).fill(
			new Array<string>(count).fill(value).join(" ")
		);
	out.block("dispinfo", () => {
		out.key("power", Math.log2(size - 1));
		out.key("startposition", `[${vec(shape.start)}]`);
		out.key("flags", 0);
		out.key("elevation", 0);
		out.key("subdiv", 0);
		rows("normals", same("0 0 1", size, size));
		rows(
			"distances",
			shape.heights.map((row) => row.map(num).join(" "))
		);
		rows("offsets", same("0 0 0", size, size));
		rows("offset_normals", same("0 0 1", size, size));
		rows(
			"alphas",
			shape.alphas.map((row) => row.map(num).join(" "))
		);
		rows("triangle_tags", same("9", (size - 1) * 2, size - 1));
		out.block("allowed_verts", () => {
			out.key("10", new Array<string>(10).fill("-1").join(" "));
		});
	});
}

function writeFace(out: Writer, face: Face): void {
	const [a, b, c] = face.points;
	if (!(a && b && c)) {
		throw new Error("a face needs three corners");
	}
	const { u, v } = textureAxes(normalOf(face.points));
	out.block("side", () => {
		out.key("id", out.nextId());
		// Hammer names the corners clockwise from outside, ours run the other way.
		out.key("plane", `(${vec(c)}) (${vec(b)}) (${vec(a)})`);
		out.key("material", face.material.toUpperCase());
		out.key("uaxis", `[${vec(u)} 0] ${num(face.scale)}`);
		out.key("vaxis", `[${vec(v)} 0] ${num(face.scale)}`);
		out.key("rotation", 0);
		out.key("lightmapscale", face.lightmap);
		out.key("smoothing_groups", 0);
		if (face.displacement) {
			writeDisplacement(out, face.displacement);
		}
	});
}

function writeBody(out: Writer, entity: Entity): void {
	out.key("id", out.nextId());
	for (const [name, value] of Object.entries(entity.keys)) {
		out.key(name, value);
	}
	if (entity.outputs) {
		const outputs = entity.outputs;
		out.block("connections", () => {
			for (const [name, effect] of outputs) {
				out.key(name, effect);
			}
		});
	}
	for (const solid of entity.solids ?? []) {
		out.block("solid", () => {
			out.key("id", out.nextId());
			for (const face of solid.faces) {
				writeFace(out, face);
			}
		});
	}
}

export function toVmf(map: OwnMap): string {
	const out = new Writer();
	out.block("versioninfo", () => {
		out.key("editorversion", 400);
		out.key("editorbuild", 0);
		out.key("mapversion", 1);
		out.key("formatversion", 100);
		out.key("prefab", 0);
	});
	out.block("world", () => writeBody(out, map.world));
	for (const entity of map.entities) {
		out.block("entity", () => writeBody(out, entity));
	}
	return out.toString();
}
