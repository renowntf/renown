"use client";

// A Join or Rejoin that is a link: its address can be copied, and a press
// leaves the site like every other Join does (launch.ts), with the sound, the
// note and the loading screen.

import type { ReactNode } from "react";

import { type Launch, launchGame } from "./launch";

export function GameLink({
	address,
	children,
	className,
	label,
	mapId,
	testId,
	verb,
}: Readonly<{
	/** The game server's `host:port`. */
	address: string;
	children: ReactNode;
	className?: string;
	/** The name for a screen reader, when the words alone do not say where. */
	label?: string;
	mapId?: Launch["mapId"];
	testId?: string;
	verb?: Launch["verb"];
}>) {
	return (
		<a
			aria-label={label}
			className={className}
			data-testid={testId}
			href={`steam://connect/${address}`}
			onClick={(event) => {
				event.preventDefault();
				launchGame({ connectAddress: address, mapId, verb });
			}}
		>
			{children}
		</a>
	);
}
