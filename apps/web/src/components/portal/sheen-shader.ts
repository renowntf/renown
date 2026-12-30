// The killstreak sheen's light, added to a weapon's own material for
// sheen-stage.ts (a gun on a tile) and lib/tf-stage-renown/held-sheen.ts (the
// gun in a merc's hands): a narrow glossy streak of the sheen colour that runs along
// the gun, as TF2 draws a Specialized Killstreak weapon.

import type * as Three from "three";

import { paintOf, paintShader } from "@/lib/tf-stage/materials";

export interface SheenUniforms {
	uSheenAt: { value: number };
	uSheenPower: { value: number };
	uSheenTint: { value: Three.Color };
}

/** The sheen on a standard material: a broad band of the tint, a hot line
 * in its middle and a thin streak behind it, crossing the gun on a slant.
 * It is added as light, so the gun's own paint shows through.
 *
 * Without `frame` the gun lies along the scene's x axis, one unit long. A gun
 * that moves in a merc's hands gives `frame` instead: from the mesh's own
 * rest pose to that same place, so the sheen stays with the gun. */
export function addSheen(
	material: Three.MeshStandardMaterial,
	uniforms: SheenUniforms,
	frame?: Three.Matrix4
) {
	const place = frame
		? "(uSheenFrame * vec4(position, 1.0)).xyz"
		: "(modelMatrix * vec4(transformed, 1.0)).xyz";
	// An item with a paint mask already has a step of its own; keep it.
	const paint = paintOf(material);
	material.onBeforeCompile = (shader) => {
		if (paint) {
			paintShader(shader, paint);
		}
		Object.assign(shader.uniforms, uniforms);
		if (frame) {
			shader.uniforms.uSheenFrame = { value: frame };
		}
		shader.vertexShader = shader.vertexShader
			.replace(
				"#include <common>",
				`#include <common>\nvarying vec3 vSheenAt;${frame ? "\nuniform mat4 uSheenFrame;" : ""}`
			)
			.replace(
				"#include <project_vertex>",
				`#include <project_vertex>\nvSheenAt = ${place};`
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				"#include <common>",
				"#include <common>\nvarying vec3 vSheenAt;\nuniform vec3 uSheenTint;\nuniform float uSheenAt;\nuniform float uSheenPower;"
			)
			.replace(
				"#include <emissivemap_fragment>",
				`#include <emissivemap_fragment>
				{
					// As TF2's sheen pass: a tinted reflection of a bright room, seen
					// only through a narrow mask that sweeps along the gun. Outside the
					// mask the gun keeps its stock paint.
					float sheenD = vSheenAt.x + vSheenAt.y * 0.35 - uSheenAt;
					float sheenMask = smoothstep(0.11, 0.0, abs(sheenD));
					float sheenEdge = exp(-sheenD * sheenD / 0.0009);
					vec3 sheenV = normalize(vViewPosition);
					vec3 sheenR = reflect(-sheenV, normal);
					// The room in the reflection: a bright ceiling and a few window
					// strips, so the shine breaks up over the gun's shape.
					float sheenRoom = smoothstep(-0.35, 0.75, sheenR.y)
						* (0.55 + 0.45 * smoothstep(0.2, 0.9, sin(sheenR.x * 7.0 + sheenR.z * 3.0)));
					float sheenFresnel = 0.35 + 0.65 * pow(1.0 - abs(dot(normal, sheenV)), 2.0);
					float sheenGloss = clamp(sheenRoom * sheenFresnel, 0.0, 1.0);
					// Only the faces that catch the room's light take the colour, as a
					// glint does; the shaded sides stay the gun's own paint.
					float sheenCatch = pow(sheenGloss, 1.6);
					vec3 sheenHot = mix(uSheenTint, vec3(1.0), 0.6);
					totalEmissiveRadiance += uSheenPower * (
						uSheenTint * sheenMask * (0.04 + 2.0 * sheenCatch)
						+ sheenHot * sheenEdge * sheenCatch * 1.4
					);
				}`
			);
	};
	const key = `renown-sheen${frame ? "-held" : ""}${paint ? "-paint" : ""}`;
	material.customProgramCacheKey = () => key;
	material.needsUpdate = true;
}
