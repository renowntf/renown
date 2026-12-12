"use client";

// Joining a server from the lobby's server list: refuses while offline or
// before the servers open, opens TF2 on the server (launch.tsx) and marks
// that server as connecting for 12 seconds, so its Join key shows it.

import { type ActivityServer, SERVERS_CLOSED } from "@renown/game-data";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { launchGame } from "./launch";
import { playSound } from "./sound";

interface ServerJoinOptions {
	/** False before the servers open (enlistment.tsx). */
	gateOpen: boolean;
	/** True, after telling the player, when there is no connection. */
	offlineRefusal: () => boolean;
}

export function useServerJoin({ gateOpen, offlineRefusal }: ServerJoinOptions) {
	const [connecting, setConnecting] = useState<string | null>(null);

	useEffect(() => {
		if (!connecting) {
			return;
		}
		const timeout = window.setTimeout(() => setConnecting(null), 12_000);
		return () => window.clearTimeout(timeout);
	}, [connecting]);

	function join(server: ActivityServer) {
		if (offlineRefusal()) {
			return;
		}
		if (!gateOpen) {
			playSound("locked");
			toast(SERVERS_CLOSED);
			return;
		}
		if (!server.connectAddress || server.players >= server.maxPlayers) {
			playSound("error");
			toast.error("That server has no open slot any more");
			return;
		}
		setConnecting(server.id);
		launchGame({
			connectAddress: server.connectAddress,
			label: server.label,
			mapId: server.mapId,
		});
	}

	return { connecting, join };
}
