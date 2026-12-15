import {
	bar,
	button,
	C,
	esc,
	FONT_BODY,
	GAME_GOLD,
	hero,
	label,
	link,
	num,
	para,
	parts,
	plural,
	QUALITY_COLOURS,
	raw,
	recipient,
	seg,
	sheet,
	stats,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, RenderedEmail } from "../types";

export interface ReferralCreditData {
	/** The friend's name as shown on Renown. */
	friendName: string;
	/** XP earned for this friend: 500 for enlisting, +250 when they link Steam. */
	xpEarned: number;
	/** What earned it: they enlisted, or they also linked Steam. */
	reason: "enlisted" | "steam";
	/** Friends called up so far, this one included. */
	totalFriends: number;
	/** Total XP earned from the drive so far. */
	totalXp: number;
	/** A milestone this friend just reached, if any: "The Recruiter badge". */
	milestoneReached?: string | null;
	/** The next milestone: REFERRAL_MILESTONES in @renown/game-data. */
	nextMilestone?: { friends: number; reward: string } | null;
	/** Their call-up code, for /join/<code>. */
	callUpCode: string;
}

export function referralCredit(
	data: ReferralCreditData,
	ctx: EmailContext
): RenderedEmail {
	const name = recipient(ctx);
	const callUp = link(ctx, `/join/${seg(data.callUpCode)}`);
	const what =
		data.reason === "steam"
			? "linked their Steam account"
			: "enlisted with your call-up link";
	const next = data.nextMilestone;

	const body = parts([
		hero({
			kicker: "Call-up answered",
			sub: [
				{ b: data.friendName },
				` ${what}. Good recruiting, ${name}. The XP already counts in your level.`,
			],
			title: `+${num(data.xpEarned)} XP earned`,
		}),
		sheet(
			parts([
				stats(
					[
						{
							color: GAME_GOLD,
							label: "This friend",
							value: `+${num(data.xpEarned)}`,
						},
						{ label: "Friends called up", value: num(data.totalFriends) },
						{ color: GAME_GOLD, label: "Drive XP", value: num(data.totalXp) },
					],
					"dark"
				),
				data.milestoneReached
					? para(
							[
								"Milestone reached: ",
								{
									color: QUALITY_COLOURS.genuine,
									t: `Genuine ${data.milestoneReached}`,
								},
								". It's on your profile now.",
							],
							"dark"
						)
					: null,
				next ? label(`Next: ${next.reward}`, "dark") : null,
				next
					? raw(
							`${bar(Math.min(1, data.totalFriends / next.friends), "dark", { height: 10 })}<div class="t-muted" style="margin-top:8px;font-family:${FONT_BODY};font-size:13px;line-height:18px;color:${C.muted}">${esc(`${num(data.totalFriends)} of ${num(next.friends)} friends. ${plural(Math.max(0, next.friends - data.totalFriends), "more friend")} to go.`)}</div>`,
							`${data.totalFriends} of ${next.friends} friends. ${plural(Math.max(0, next.friends - data.totalFriends), "more friend")} to go.`,
							"dark",
							{ bottom: 20 }
						)
					: null,
				para(
					["Keep the call-ups coming: ", { href: callUp, t: callUp }],
					"dark",
					{ breakAnywhere: true, size: 14 }
				),
			]),
			{ form: "Recruitment office", stamp: "Credited" }
		),
		button("See my recruits", link(ctx, "/enlist"), "dark", {
			top: 4,
			variant: "red",
		}),
	]);

	return shell(
		{
			body,
			preheader: `${data.friendName} ${what}. ${num(data.totalFriends)} friends called up so far.`,
			reason:
				"You got this because a friend used your call-up link and you allow recruitment emails.",
			subject: `${data.friendName} answered your call-up: +${num(data.xpEarned)} XP`,
			tag: "Recruitment",
		},
		ctx
	);
}
