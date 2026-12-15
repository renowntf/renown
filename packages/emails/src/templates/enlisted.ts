import {
	button,
	GAME_GOLD,
	hero,
	label,
	ledger,
	link,
	linkBox,
	num,
	para,
	parts,
	plate,
	recipient,
	seg,
	sheet,
	stats,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, RenderedEmail } from "../types";

export interface XpWay {
	title: string;
	/** What it pays, as shown: "+50 XP a day". */
	pays: string;
	/** Where to do it, a site path. */
	path?: string;
}

/**
 * Ways an enlisted merc earns XP. Mirrors RECRUIT_ORDERS,
 * CHECK_IN_XP, CHECK_IN_STREAKS and REFERRAL_XP in @renown/game-data
 * (recruitment.ts), and the update page's name and path, LAUNCH_UPDATE
 * (launch-update.ts). Pass `xpWays` to override.
 */
export const DEFAULT_XP_WAYS: readonly XpWay[] = [
	{ pays: "+50 XP a day", path: "/enlist", title: "Report for duty each day" },
	{ pays: "Up to +1,000 XP", title: "Keep a streak going for 30 days" },
	{ pays: "+500 XP each", title: "Call up a friend with your link" },
	{ pays: "+250 XP more", title: "When that friend links Steam" },
	{ pays: "+250 XP", path: "/login", title: "Link your Steam account" },
	{
		pays: "+100 XP",
		path: "/season-0",
		title: "Read The Foundry update page",
	},
];

export interface EnlistedData {
	/** Their place in the queue: recruit No. 1,204. */
	recruitNumber: number;
	/** Their call-up code, for /join/<code>. */
	callUpCode: string;
	/** The season in force, the label of the season config the API serves
	 * (game-data DEFAULT_SEASON until Admin sets another). Never typed here. */
	seasonName: string;
	/**
	 * The day the servers open, as display text ("Saturday 12 December"),
	 * once Admin has set it. Without it the mail names no day at all.
	 */
	opensOn?: string | null;
	/** XP earned so far (250 for signing the papers). */
	earnedXp: number;
	/** Override the list of ways to earn XP. */
	xpWays?: readonly XpWay[];
}

export function enlisted(data: EnlistedData, ctx: EmailContext): RenderedEmail {
	const name = recipient(ctx);
	const callUp = link(ctx, `/join/${seg(data.callUpCode)}`);
	const ways = data.xpWays ?? DEFAULT_XP_WAYS;
	const recruitNo = `No. ${num(data.recruitNumber)}`;
	const opensOn = data.opensOn?.trim() || null;

	const body = parts([
		hero({
			kicker: `${data.seasonName} enlistment`,
			sub: `Welcome aboard, ${name}. Your papers are signed and stamped, and that recruit number is yours for good. Nobody gets it after you.`,
			title: "You're on the list",
		}),
		sheet(
			parts([
				stats(
					[
						{ label: "Recruit", value: recruitNo },
						{
							color: GAME_GOLD,
							label: "XP earned",
							value: num(data.earnedXp),
						},
						...(opensOn ? [{ label: "Servers open", value: opensOn }] : []),
					],
					"dark"
				),
				para(
					`Every point you earn counts in your ${data.seasonName} level straight away. None of it touches combat: XP buys titles and badges, it is earned and never sold.`,
					"dark"
				),
			]),
			{ form: "Enlistment papers", stamp: "Enlisted" }
		),
		plate("Ways to earn XP", "dark"),
		ledger(
			ways.map((way) => ({
				main: way.path
					? { href: link(ctx, way.path), t: way.title }
					: way.title,
				value: { color: GAME_GOLD, t: way.pays },
			})),
			"dark"
		),
		label("Your call-up link", "dark", { top: 4 }),
		linkBox(callUp, "dark"),
		para(
			"Send it to the friends you want on your squad. Each one who enlists with it earns you XP and counts towards the Recruiter badge and the Squad Leader title.",
			"dark",
			{ bottom: 22, muted: true, size: 13 }
		),
		button("Open my enlistment", link(ctx, "/enlist"), "dark", {
			variant: "red",
		}),
	]);

	return shell(
		{
			body,
			preheader: `Recruit ${recruitNo}. ${num(data.earnedXp)} XP earned, and your call-up link is inside.`,
			reason: `You got this because you enlisted for ${data.seasonName} on Renown with this address.`,
			subject: `You're on the list, recruit ${recruitNo}`,
			tag: "Enlisted",
		},
		ctx
	);
}
