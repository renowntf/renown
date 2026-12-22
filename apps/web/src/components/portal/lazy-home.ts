"use client";

// The parts of the portal (renown-portal.tsx) not every page or visitor
// needs, each its own chunk; warm-later.ts fetches them after the page.
//   LobbyView        the home page and the Play addresses. Drawn on the
//                    server there, so its chunk comes with the page.
//   PostMatchQueue   the next match's card, for a signed-in player.

import dynamic from "next/dynamic";

import { warmLater } from "../shell/warm-later";

const loadLobby = () =>
	import("../lobby/lobby-view").then((module) => module.LobbyView);
const loadPostMatch = () =>
	import("./post-match-queue").then((module) => module.PostMatchQueue);

export const LobbyView = dynamic(loadLobby);
export const PostMatchQueue = dynamic(loadPostMatch, { ssr: false });

warmLater(loadLobby);
