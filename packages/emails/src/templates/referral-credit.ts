import {
	bar,
	button,
	C,
	esc,
	FONT_BODY,
	hero,
	inset,
	label,
	link,
	num,
	para,
	parts,
	plural,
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
	/** XP banked for this friend: 500 for enlisting, +250 when they link Steam. */
	xpBanked: number;
	/** What earned it: they enlisted, or they also linked Steam. */
	reason: "enlisted" | "steam";
	/** Friends called up so far, this one included. */
	totalFriends: number;
	/** Total XP banked from the drive so far. */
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
				` ${what}. Good recruiting, ${name}. The XP is banked.`,
			],
			title: `+${num(data.xpBanked)} XP banked`,
		}),
		sheet(
			parts([
				inset(
					stats(
						[
							{
								color: C.gold,
								label: "This friend",
								value: `+${num(data.xpBanked)}`,
							},
							{ label: "Friends called up", value: num(data.totalFriends) },
							{ color: C.gold, label: "Drive XP", value: num(data.totalXp) },
						],
						"inset",
						{ bottom: 6 }
					)
				),
				data.milestoneReached
					? para(
							[
								"Milestone reached: ",
								{ color: "#4d7455", t: `Genuine ${data.milestoneReached}` },
								". It is on your profile now.",
							],
							"paper"
						)
					: null,
				next ? label(`Next: ${next.reward}`, "paper") : null,
				next
					? raw(
							`${bar(Math.min(1, data.totalFriends / next.friends), "paper", { height: 10 })}<div style="margin-top:6px;font-family:${FONT_BODY};font-size:12px;line-height:17px;color:${C.inkMuted}">${esc(`${num(data.totalFriends)} of ${num(next.friends)} friends. ${plural(Math.max(0, next.friends - data.totalFriends), "more friend")} to go.`)}</div>`,
							`${data.totalFriends} of ${next.friends} friends. ${plural(Math.max(0, next.friends - data.totalFriends), "more friend")} to go.`,
							"paper",
							{ bottom: 18 }
						)
					: null,
				para(
					["Keep the call-ups coming: ", { href: callUp, t: callUp }],
					"paper",
					{ size: 13 }
				),
			]),
			{ form: "Recruitment office", stamp: "Credited" }
		),
		button("See my recruits", link(ctx, "/enlist"), "dark", { top: 8 }),
	]);

	return shell(
		{
			body,
			preheader: `${data.friendName} ${what}. ${num(data.totalFriends)} friends called up so far.`,
			reason:
				"You got this because a friend used your call-up link and you allow recruitment emails.",
			subject: `${data.friendName} answered your call-up: +${num(data.xpBanked)} XP`,
			tag: "Recruitment",
		},
		ctx
	);
}
