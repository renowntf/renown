"use client";

// The parts of the portal (renown-portal.tsx) not every page or visitor
// needs, each its own chunk; warm-later.ts fetches them after the page.
//   LobbyView        the home page and the Play addresses. Drawn on the
//                    server there, so its chunk comes with the page.
//   PostMatchQueue   the next match's card, for a signed-in player.
// The import stands inside dynamic(): only there does Next see it and link
// the chunk's stylesheets in the server's HTML. Through a named function the
// lobby was drawn without its styles first, then jumped into place.

import dynamic from "next/dynamic";

import { warmLater } from "../shell/warm-later";

const loadLobby = () =>
	import("../lobby/lobby-view").then((module) => module.LobbyView);
const loadPostMatch = () =>
	import("./post-match-queue").then((module) => module.PostMatchQueue);

export const LobbyView = dynamic(() =>
	import("../lobby/lobby-view").then((module) => module.LobbyView)
);
export const PostMatchQueue = dynamic(loadPostMatch, { ssr: false });

warmLater(loadLobby);
