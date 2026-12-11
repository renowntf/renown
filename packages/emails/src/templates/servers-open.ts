import {
	bullets,
	button,
	GAME_GOLD,
	hero,
	link,
	num,
	para,
	parts,
	plate,
	QUALITY_COLOURS,
	recipient,
	sheet,
	stats,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, RenderedEmail } from "../types";

export interface ServersOpenData {
	/** The season in force, the label of the season config the API serves
	 * (game-data DEFAULT_SEASON until Admin sets another). Never typed here. */
	seasonName: string;
	/** Where to play, a site path. Defaults to /play. */
	playPath?: string;
	/** Regions with servers up now: ["Europe", "North America East"]. */
	regions?: readonly string[];
	/** XP they banked before opening day, now paid in. */
	bankedXp?: number | null;
	/** The season level that XP bought them. */
	startingLevel?: number | null;
	/** Early rewards waiting in their locker, by label. */
	earlyRewards?: readonly string[];
}

/** The "Play is open" notice, for mercs who ticked the box. */
export function serversOpen(
	data: ServersOpenData,
	ctx: EmailContext
): RenderedEmail {
	const name = recipient(ctx);
	const play = link(ctx, data.playPath ?? "/play");
	const banked = data.bankedXp ?? 0;
	const regions = data.regions ?? [];
	const rewards = data.earlyRewards ?? [];

	const sheetParts = parts([
		banked > 0
			? stats(
					[
						{ color: GAME_GOLD, label: "XP paid in", value: num(banked) },
						{
							color: GAME_GOLD,
							label: "You start at",
							value: `Level ${num(data.startingLevel ?? 1)}`,
						},
						{ label: "Season", value: data.seasonName },
					],
					"dark"
				)
			: null,
		regions.length > 0 ? plate("Servers up now", "dark") : null,
		regions.length > 0 ? bullets([...regions], "dark") : null,
		rewards.length > 0 ? plate("Waiting in your locker", "dark") : null,
		rewards.length > 0
			? bullets(
					rewards.map((r) => [
						{ color: QUALITY_COLOURS.genuine, t: `Genuine ${r}` },
					]),
					"dark"
				)
			: null,
	]);

	const body = parts([
		hero({
			kicker: `${data.seasonName} is live`,
			sub: `You asked us to tell you, ${name}, so here it is: the servers are open and the first wave is already rolling out.`,
			title: "Play is open",
		}),
		sheet(sheetParts, { form: "Opening day", stamp: "Open" }),
		para(
			"Join a server, finish a wave, and your first contract ticks over. The robots have waited long enough.",
			"dark",
			{ top: 4 }
		),
		button("Play now", play, "dark", { variant: "red" }),
	]);

	return shell(
		{
			body,
			preheader:
				banked > 0
					? `${data.seasonName} is live. Your ${num(banked)} banked XP is paid in.`
					: `${data.seasonName} is live. The first wave is rolling out.`,
			reason:
				"You got this because you asked to be told when the Renown servers open. This notice is sent once.",
			subject: `The servers are open: ${data.seasonName} is live`,
			tag: "Servers open",
		},
		ctx
	);
}
