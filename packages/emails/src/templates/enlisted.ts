import {
	button,
	C,
	esc,
	FONT_BODY,
	FONT_HEAD,
	hero,
	inset,
	label,
	link,
	num,
	para,
	parts,
	plate,
	raw,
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
 * Ways to bank XP before the servers open. Mirrors RECRUIT_ORDERS,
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
	/** When the servers open, as display text, if known: "Saturday 12 December". */
	opensOn?: string | null;
	/** XP banked so far (250 for signing the papers). */
	bankedXp: number;
	/** Override the list of ways to bank XP. */
	xpWays?: readonly XpWay[];
}

export function enlisted(data: EnlistedData, ctx: EmailContext): RenderedEmail {
	const name = recipient(ctx);
	const callUp = link(ctx, `/join/${seg(data.callUpCode)}`);
	const ways = data.xpWays ?? DEFAULT_XP_WAYS;
	const recruitNo = `No. ${num(data.recruitNumber)}`;

	const wayRows = ways
		.map((way) => {
			const title = way.path
				? `<a href="${esc(link(ctx, way.path))}" target="_blank" style="color:${C.ink};text-decoration:underline">${esc(way.title)}</a>`
				: esc(way.title);
			return `<tr><td style="padding:8px 8px 8px 0;border-bottom:1px solid ${C.paperEdge};font-family:${FONT_BODY};font-size:14px;line-height:20px;color:${C.ink}">${title}</td><td align="right" class="h" style="padding:8px 0;border-bottom:1px solid ${C.paperEdge};font-family:${FONT_HEAD};font-size:17px;line-height:20px;font-weight:bold;color:${C.red};white-space:nowrap">${esc(way.pays)}</td></tr>`;
		})
		.join("");

	const linkBox = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${C.paperTile}" style="background-color:${C.paperTile};border:1px dashed ${C.inkMuted};padding:12px 14px;font-family:${FONT_BODY};font-size:14px;line-height:20px;word-break:break-all"><a href="${esc(callUp)}" target="_blank" style="color:${C.red};font-weight:bold;text-decoration:none">${esc(callUp)}</a></td></tr></table>`;

	const body = parts([
		hero({
			kicker: `${data.seasonName} enlistment`,
			sub: `Welcome to the list, ${name}. Your papers are signed and your number is yours for good. When the servers open, you will be among the first through the door.`,
			title: "You are on the list",
		}),
		sheet(
			parts([
				inset(
					stats(
						[
							{ label: "Recruit", value: recruitNo },
							{ color: C.gold, label: "XP banked", value: num(data.bankedXp) },
							{
								label: "Servers open",
								value: data.opensOn ? data.opensOn : "Soon",
							},
						],
						"inset",
						{ bottom: 6 }
					)
				),
				para(
					[
						`Every point of XP you bank now is paid into your ${data.seasonName} level the day the servers open. None of it touches combat: it is XP, titles and badges, earned and never sold.`,
					],
					"paper"
				),
				plate("Bank XP before day one", "paper"),
				raw(
					`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${wayRows}</table>`,
					ways
						.map(
							(w) =>
								`- ${w.title}: ${w.pays}${w.path ? ` (${link(ctx, w.path)})` : ""}`
						)
						.join("\n"),
					"paper",
					{ bottom: 18 }
				),
				label("Your call-up link", "paper"),
				raw(linkBox, `Your call-up link: ${callUp}`, "paper", { bottom: 10 }),
				para(
					"Send it to the friends you want on your squad. Each one who enlists with it banks you XP and counts towards the Recruiter badge and the Squad Leader title.",
					"paper",
					{ muted: true, size: 13 }
				),
			]),
			{
				fileNo: `Recruit ${recruitNo}`,
				form: "Mann Co. enlistment papers",
				stamp: "Enlisted",
			}
		),
		button("Open my enlistment", link(ctx, "/enlist"), "dark", { top: 8 }),
	]);

	return shell(
		{
			body,
			preheader: `Recruit ${recruitNo}. ${num(data.bankedXp)} XP banked, and your call-up link is inside.`,
			reason: `You got this because you enlisted for ${data.seasonName} on Renown with this address.`,
			subject: `You are on the list, recruit ${recruitNo}`,
			tag: "Enlisted",
		},
		ctx
	);
}
