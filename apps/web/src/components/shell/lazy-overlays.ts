"use client";

// The portal's overlays that only open on demand (renown-portal.tsx): the
// system menu and the screen while TF2 opens. Each is its own chunk, so the
// first view does not load them; warm-later.ts fetches them after the page.

import dynamic from "next/dynamic";

import { warmLater } from "./warm-later";

const loadSystemMenu = () =>
	import("./system-menu").then((module) => module.SystemMenu);
const loadLaunch = () =>
	import("./launch-overlay").then((module) => module.LaunchOverlay);

export const SystemMenu = dynamic(loadSystemMenu, { ssr: false });
export const LaunchOverlay = dynamic(loadLaunch, { ssr: false });

warmLater(loadSystemMenu, loadLaunch);
