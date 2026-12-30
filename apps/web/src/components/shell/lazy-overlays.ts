"use client";

// The portal's parts that only show on demand (renown-portal.tsx): the system
// menu, the screen while TF2 opens, and the bar of a queue or a match you are
// in. Each is its own chunk, so the first view does not load them;
// warm-later.ts fetches them after the page.

import dynamic from "next/dynamic";

import { warmLater } from "./warm-later";

const loadSystemMenu = () =>
	import("./system-menu").then((module) => module.SystemMenu);
const loadLaunch = () =>
	import("./launch-overlay").then((module) => module.LaunchOverlay);
const loadQueueBar = () =>
	import("./queue-status-bar").then((module) => module.QueueStatusBar);

export const SystemMenu = dynamic(loadSystemMenu, { ssr: false });
export const LaunchOverlay = dynamic(loadLaunch, { ssr: false });
export const QueueStatusBar = dynamic(loadQueueBar, { ssr: false });

warmLater(loadQueueBar, loadSystemMenu, loadLaunch);
