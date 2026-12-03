import {
	asset,
	button,
	C,
	esc,
	FONT_BODY,
	FONT_HEAD,
	hero,
	link,
	media,
	para,
	parts,
	plural,
	recipient,
	sheet,
} from "../kit";
import { shell } from "../layout";
import type { EmailContext, RenderedEmail } from "../types";

export interface PartyInviteData {
	/** The friend's name as shown on Renown. */
	inviterName: string;
	/** "Broken Parts". */
	missionName: string;
	/** "Mann Manor", shown with the mission. */
	mapName?: string | null;
	/** "mvm_mannworks": picks /assets/maps/<mapId>.png. */
	mapId?: string | null;
	/** Override the map picture, a site path (workshop maps are .jpg). */
	mapImagePath?: string | null;
	/** "Advanced", "Expert". */
	difficulty?: string | null;
	/** Absolute link or site path that joins the squad. */
	joinUrl: string;
	/** Who is in the squad already, by name. */
	squad?: readonly string[];
	/** Squad size limit, usually 6. */
	maxSize?: number;
	/** How long the invite holds. */
	expiresInMinutes?: number | null;
}

export function partyInvite(
	data: PartyInviteData,
	ctx: EmailContext
): RenderedEmail {
	const name = recipient(ctx);
	const join = link(ctx, data.joinUrl);
	const squad = data.squad ?? [data.inviterName];
	const max = data.maxSize ?? 6;
	const open = Math.max(0, max - squad.length);
	const where = [data.mapName, data.difficulty].filter(Boolean).join(", ");
	const imgPath =
		data.mapImagePath ??
		(data.mapId ? `/assets/maps/${encodeURIComponent(data.mapId)}.png` : null);

	const missionHtml = `<div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.red}">Mission</div><div class="h" style="margin-top:2px;font-family:${FONT_HEAD};font-size:26px;line-height:28px;font-weight:bold;text-transform:uppercase;color:${C.ink}">${esc(data.missionName)}</div>${where ? `<div style="margin-top:4px;font-family:${FONT_BODY};font-size:13px;line-height:18px;color:${C.inkMuted}">${esc(where)}</div>` : ""}<div style="margin-top:12px;font-family:${FONT_BODY};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.red}">Squad, ${esc(`${squad.length} of ${max}`)}</div><div style="margin-top:3px;font-family:${FONT_BODY};font-size:13px;line-height:19px;color:${C.ink}">${squad.map((m) => esc(m)).join(", ")}${open > 0 ? `<span style="color:${C.inkMuted}">, ${esc(plural(open, "open slot"))}</span>` : ""}</div>`;
	const missionText = [
		`Mission: ${data.missionName}${where ? ` (${where})` : ""}`,
		`Squad, ${squad.length} of ${max}: ${squad.join(", ")}`,
	].join("\n");

	const body = parts([
		hero({
			kicker: "Squad invite",
			sub: [
				{ b: data.inviterName },
				` wants you on their squad, ${name}. Their seat is warm, the upgrade station is stocked, and there is room for one more Heavy. Or whoever you are.`,
			],
			title: "You have been called up",
		}),
		sheet(
			parts([
				imgPath
					? media(
							{
								alt: data.mapName ? `${data.mapName} map` : "Mission map",
								height: 124,
								src: asset(ctx, imgPath),
								width: 220,
							},
							missionHtml,
							missionText,
							"paper"
						)
					: {
							html: `<tr><td class="pp" style="padding:0 26px 14px 26px">${missionHtml}</td></tr>`,
							text: missionText,
						},
			]),
			{ form: "Squad orders", stamp: "Urgent" }
		),
		button("Join the squad", join, "dark", { top: 8, variant: "red" }),
		data.expiresInMinutes
			? para(
					`The invite holds for ${plural(data.expiresInMinutes, "minute")}. After that, ask ${data.inviterName} for a new one.`,
					"dark",
					{ muted: true, size: 13 }
				)
			: null,
	]);

	return shell(
		{
			body,
			preheader: `${data.inviterName} invited you to ${data.missionName}. ${open > 0 ? plural(open, "slot") + " open." : "Squad is full, be quick."}`,
			reason:
				"You got this because a friend invited you to a squad and you allow squad invites by email. Turn them off in your preferences.",
			subject: `${data.inviterName} invited you to a squad: ${data.missionName}`,
			tag: "Squad invite",
		},
		ctx
	);
}
