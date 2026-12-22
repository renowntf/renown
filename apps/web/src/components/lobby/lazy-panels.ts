"use client";

// The panels that open over the lobby (lobby-view.tsx): the mission picker,
// the party sheet and the taunt shop. Each is its own chunk, so the lobby does
// not wait for them; warm-later.ts fetches them after the page, so opening one
// does not wait either. A Play address opens with the picker up: the server
// draws it there, and its chunk comes with the page. Its import stands inside
// dynamic(), so its stylesheets are in that HTML too (portal/lazy-home.ts).

import dynamic from "next/dynamic";

import { warmLater } from "../shell/warm-later";

const loadPicker = () =>
	import("../portal/mission-picker").then((module) => module.MissionPicker);
const loadParty = () =>
	import("../portal/party-panels").then((module) => module.PartyPanels);
const loadTaunts = () =>
	import("./taunt-shop").then((module) => module.TauntShop);

export const MissionPicker = dynamic(() =>
	import("../portal/mission-picker").then((module) => module.MissionPicker)
);
export const PartyPanels = dynamic(loadParty, { ssr: false });
export const TauntShop = dynamic(loadTaunts, { ssr: false });

warmLater(loadPicker, loadParty, loadTaunts);
