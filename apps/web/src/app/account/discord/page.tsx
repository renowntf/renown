import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DiscordLinkPanel } from "@/components/discord/discord-link-panel";
import { SoloFrame } from "@/components/portal/solo-frame";
import { discordLinkOpen } from "@/lib/discord-link-gate";
import { pageMeta } from "@/lib/site";

// Where /link in Renown's Discord app sends its caller: the signed-in merc
// confirms the Discord account, or unlinks it. Nothing on the site links
// here; the bot hands out the address. While the Discord app is off the page
// is the site's 404 (lib/discord-link-gate.ts).

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMeta({
	description:
		"Link your Discord account to your Renown account, or unlink it.",
	noIndex: true,
	path: "/account/discord",
	title: "Discord",
});

export default async function AccountDiscordPage() {
	if (!(await discordLinkOpen())) {
		notFound();
	}
	return (
		<SoloFrame>
			<DiscordLinkPanel />
		</SoloFrame>
	);
}
