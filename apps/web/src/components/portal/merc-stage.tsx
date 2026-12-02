"use client";

// The merc on the loadout card, in 3D: the class's own TF2 model holding its
// stock primary, playing its idle. Drag to turn it, click to spin it once.
// three.js loads only here, after the card is on screen. Until the model is
// ready, or when the device has no WebGL, the painted class art shows.

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const MODEL_URL = "/assets/renown/models";

/** Where the camera rests: a three-quarter view, like the game's loadout. */
const REST_YAW = -0.42;

type Stage = {
	dispose: () => void;
	spin: () => void;
};

async function createStage(
	canvas: HTMLCanvasElement,
	modelUrl: string,
	silhouette: boolean,
	fitWidth: boolean,
	robotLight: boolean,
	reducedMotion: boolean,
	onReady: () => void,
	onFail: () => void
): Promise<Stage> {
	const THREE = await import("three");
	const { GLTFLoader } = await import(
		"three/examples/jsm/loaders/GLTFLoader.js"
	);
	const { MeshoptDecoder } = await import(
		"three/examples/jsm/libs/meshopt_decoder.module.js"
	);

	const renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
		canvas,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.toneMappingExposure = 1.15;

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);

	if (robotLight) {
		// Robots are painted steel: a neutral studio light so the BLU paint
		// and the grey plating read true, not the mercs' warm brown cast. A
		// soft room reflection gives the metal its sheen, a cool fill opens
		// the shadow side, and a white rim cuts the shape out.
		const { RoomEnvironment } = await import(
			"three/examples/jsm/environments/RoomEnvironment.js"
		);
		const pmrem = new THREE.PMREMGenerator(renderer);
		const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
		pmrem.dispose();
		scene.environment = room;
		scene.environmentIntensity = 0.55;
		renderer.toneMappingExposure = 1.3;
		scene.add(new THREE.HemisphereLight(0xf2_f5_ff, 0x2e_33_3a, 1.4));
		const key = new THREE.DirectionalLight(0xff_f6_ea, 2.6);
		key.position.set(-2.2, 3, 4);
		scene.add(key);
		const fill = new THREE.DirectionalLight(0xc8_dc_ff, 1.1);
		fill.position.set(3, 1.2, 3);
		scene.add(fill);
		const rim = new THREE.DirectionalLight(0xff_ff_ff, 3);
		rim.position.set(2.5, 2.8, -3.2);
		scene.add(rim);
	} else {
		// TF2's look: warm key light, cool fill from below, and a bright rim
		// that cuts the silhouette out of the background.
		scene.add(new THREE.HemisphereLight(0xff_f1_dc, 0x5b_4a_3c, 1.6));
		const key = new THREE.DirectionalLight(0xff_e2_b8, 2.4);
		key.position.set(-2, 3, 4);
		scene.add(key);
		const rim = new THREE.DirectionalLight(0xff_f6_e6, 3.2);
		rim.position.set(2.5, 2.5, -3);
		scene.add(rim);
	}

	const turntable = new THREE.Group();
	scene.add(turntable);

	let mixer: InstanceType<typeof THREE.AnimationMixer> | null = null;
	let disposed = false;
	/** The model's bounds, once it is in: height, and the widest it gets
	 * while it turns. */
	let framed: { height: number; width: number } | null = null;

	// Fit the model by its height, and with fitWidth also by its turning
	// width, so a wide robot or the Tank stays inside a narrow stage.
	function frame() {
		if (!framed) {
			return;
		}
		const { height, width } = framed;
		const half = (camera.fov * Math.PI) / 360;
		let distance = (height * 0.62) / Math.tan(half);
		if (fitWidth) {
			const halfWide = Math.atan(Math.tan(half) * camera.aspect);
			distance = Math.max(
				distance,
				(width * 0.5) / Math.tan(halfWide) + width * 0.3
			);
			// Feet on the plinth: the floor sits near the foot of the view.
			const reach = distance * Math.tan(half);
			const aim = Math.max(height * 0.5, reach * 0.8);
			camera.position.set(0, aim + height * 0.05, distance);
			camera.lookAt(0, aim, 0);
			return;
		}
		camera.position.set(0, height * 0.55, distance);
		camera.lookAt(0, height * 0.5, 0);
	}

	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	loader.load(
		modelUrl,
		(gltf) => {
			if (disposed) {
				return;
			}
			const model = gltf.scene;
			model.traverse((child) => {
				const mesh = child as InstanceType<typeof THREE.Mesh>;
				if (mesh.isMesh) {
					mesh.frustumCulled = false;
					// Not met yet: a flat shadow of the shape, nothing more.
					if (silhouette) {
						mesh.material = new THREE.MeshBasicMaterial({ color: 0x1c_1a_19 });
					} else if (robotLight) {
						// Plating, not cloth: a little metal and a tighter shine.
						const materials = Array.isArray(mesh.material)
							? mesh.material
							: [mesh.material];
						for (const material of materials) {
							const standard = material as InstanceType<
								typeof THREE.MeshStandardMaterial
							>;
							if (standard.isMeshStandardMaterial) {
								standard.metalness = 0.25;
								standard.roughness = 0.55;
							}
						}
					}
				}
			});
			turntable.add(model);
			const clip = gltf.animations[0];
			if (clip) {
				mixer = new THREE.AnimationMixer(model);
				mixer.clipAction(clip).play();
				mixer.update(0);
			}
			// Frame the merc from the posed bounds, feet on the burst.
			model.updateMatrixWorld(true);
			const box = new THREE.Box3().setFromObject(model);
			const size = box.getSize(new THREE.Vector3());
			const center = box.getCenter(new THREE.Vector3());
			model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
			framed = { height: size.y, width: Math.hypot(size.x, size.z) };
			resize();
			onReady();
		},
		undefined,
		() => {
			if (!disposed) {
				onFail();
			}
		}
	);

	// ---------- Turning ----------
	let yaw = REST_YAW;
	let velocity = 0;
	let spinLeft = 0;
	let dragging = false;
	let lastX = 0;
	let moved = 0;

	const onDown = (event: PointerEvent) => {
		dragging = true;
		moved = 0;
		lastX = event.clientX;
		velocity = 0;
		spinLeft = 0;
		canvas.setPointerCapture(event.pointerId);
	};
	const onMove = (event: PointerEvent) => {
		if (!dragging) {
			return;
		}
		const dx = event.clientX - lastX;
		lastX = event.clientX;
		moved += Math.abs(dx);
		velocity = dx * 0.012;
		yaw += velocity;
	};
	const onUp = () => {
		dragging = false;
	};
	canvas.addEventListener("pointerdown", onDown);
	canvas.addEventListener("pointermove", onMove);
	canvas.addEventListener("pointerup", onUp);
	canvas.addEventListener("pointercancel", onUp);

	// ---------- Drawing ----------
	function resize() {
		const { clientWidth, clientHeight } = canvas;
		if (!(clientWidth && clientHeight)) {
			return;
		}
		renderer.setSize(clientWidth, clientHeight, false);
		camera.aspect = clientWidth / clientHeight;
		camera.updateProjectionMatrix();
		frame();
	}
	const resizeObserver = new ResizeObserver(resize);
	resizeObserver.observe(canvas);

	let visible = true;
	const intersection = new IntersectionObserver(([entry]) => {
		visible = Boolean(entry?.isIntersecting);
	});
	intersection.observe(canvas);

	const clock = new THREE.Clock();
	renderer.setAnimationLoop(() => {
		const delta = Math.min(clock.getDelta(), 0.1);
		if (!visible || document.hidden) {
			return;
		}
		if (!dragging) {
			if (spinLeft > 0) {
				const step = Math.min(
					spinLeft,
					delta * 9 * Math.max(0.25, spinLeft / Math.PI)
				);
				yaw += step;
				spinLeft -= step;
			} else {
				yaw += velocity;
				velocity *= 0.92;
			}
		}
		turntable.rotation.y = yaw;
		if (mixer && !reducedMotion) {
			mixer.update(delta);
		}
		renderer.render(scene, camera);
	});

	return {
		dispose() {
			disposed = true;
			renderer.setAnimationLoop(null);
			resizeObserver.disconnect();
			intersection.disconnect();
			canvas.removeEventListener("pointerdown", onDown);
			canvas.removeEventListener("pointermove", onMove);
			canvas.removeEventListener("pointerup", onUp);
			canvas.removeEventListener("pointercancel", onUp);
			scene.traverse((child) => {
				const mesh = child as InstanceType<typeof THREE.Mesh>;
				if (mesh.isMesh) {
					mesh.geometry.dispose();
					const materials = Array.isArray(mesh.material)
						? mesh.material
						: [mesh.material];
					for (const material of materials) {
						for (const value of Object.values(material)) {
							if (value instanceof THREE.Texture) {
								value.dispose();
							}
						}
						material.dispose();
					}
				}
			});
			scene.environment?.dispose();
			renderer.dispose();
		},
		spin() {
			if (moved < 4 && !reducedMotion) {
				spinLeft = Math.PI * 2;
			}
		},
	};
}

function hasWebGL(): boolean {
	try {
		const probe = document.createElement("canvas");
		return Boolean(probe.getContext("webgl2") ?? probe.getContext("webgl"));
	} catch {
		return false;
	}
}

export function MercStage({
	classId,
	className = "lo-stage",
	label,
	fallbackSrc,
	modelUrl,
	silhouette = false,
}: {
	classId: string;
	/** The block class of the stage, for a stage styled elsewhere. */
	className?: string;
	label: string;
	fallbackSrc: string;
	/** Another model than the class's merc, such as a robot. */
	modelUrl?: string;
	/** Draw the model as a flat dark shadow. */
	silhouette?: boolean;
}) {
	const url = modelUrl ?? `${MODEL_URL}/${classId}.glb`;
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<Stage | null>(null);
	const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}
		if (!hasWebGL()) {
			setState("failed");
			return;
		}
		setState("loading");
		let cancelled = false;
		const reducedMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)"
		).matches;
		createStage(
			canvas,
			url,
			silhouette,
			Boolean(modelUrl),
			// Only robots and the Tank come in with their own model.
			Boolean(modelUrl),
			reducedMotion,
			() => !cancelled && setState("ready"),
			() => !cancelled && setState("failed")
		)
			.then((stage) => {
				if (cancelled) {
					stage.dispose();
				} else {
					stageRef.current = stage;
				}
			})
			.catch(() => !cancelled && setState("failed"));
		return () => {
			cancelled = true;
			stageRef.current?.dispose();
			stageRef.current = null;
		};
	}, [url, silhouette]);

	return (
		<span className={`${className} is-${state}`}>
			<Image
				alt=""
				className={`${className}__fallback`}
				height={220}
				key={classId}
				src={fallbackSrc}
				unoptimized
				width={220}
			/>
			<canvas
				aria-label={`${label} model. Drag to turn, click to spin.`}
				className={`${className}__canvas`}
				data-sound="none"
				key={`canvas-${url}-${silhouette}`}
				onClick={() => stageRef.current?.spin()}
				ref={canvasRef}
				role="img"
			/>
		</span>
	);
}
