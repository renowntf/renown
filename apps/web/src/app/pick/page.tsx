import type { Metadata } from "next";

import { PickScreen } from "@/components/pick/pick-screen";

// Opened by the game server in the MOTD window (purpose "pick" on the MOTD
// ticket). Not a page anyone browses to, so it stays out of search.
export const metadata: Metadata = {
	robots: { follow: false, index: false },
	title: "Pick a perk",
};

export default function PickPage() {
	return <PickScreen />;
}
