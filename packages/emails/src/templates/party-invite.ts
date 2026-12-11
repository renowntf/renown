import {
	asset,
	button,
	C,
	esc,
	FONT_BODY,
	FONT_HEAD,
	FONT_LABEL,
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
	/** "Advanced", "Expert". */
	difficulty?: string | null;
	/** How long the invite holds. */
	expiresInMinutes?: number | null;
	/** The friend's name as shown on Renown. */
	inviterName: string;
	/** Absolute link or site path that joins the squad. */
	joinUrl: string;
	/** "mvm_mannworks": picks /assets/maps/<mapId>.png. */
	mapId?: string | null;
	/** Override the map picture, a site path (workshop maps are .jpg). */
	mapImagePath?: string | null;
	/** "Mann Manor", shown with the mission. */
	mapName?: string | null;
	/** Squad size limit, usually 6. */
	maxSize?: number;
	/** "Broken Parts". */
	missionName: string;
	/** Who is in the squad already, by name. */
	squad?: readonly string[];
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

	const small = `font-family:${FONT_LABEL};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.link}`;
	const missionHtml = `<div class="t-red" style="${small}">Mission</div><div class="t-head" style="margin-top:4px;font-family:${FONT_HEAD};font-size:24px;line-height:28px;font-weight:bold;color:${C.head}">${esc(data.missionName)}</div>${where ? `<div class="t-muted" style="margin-top:4px;font-family:${FONT_BODY};font-size:13px;line-height:18px;color:${C.muted}">${esc(where)}</div>` : ""}<div class="t-red" style="margin-top:14px;${small}">Squad, ${esc(`${squad.length} of ${max}`)}</div><div class="t-ink" style="margin-top:4px;font-family:${FONT_BODY};font-size:14px;line-height:20px;color:${C.ink}">${squad.map((m) => esc(m)).join(", ")}${open > 0 ? `<span class="t-muted" style="color:${C.muted}">, ${esc(plural(open, "open slot"))}</span>` : ""}</div>`;
	const missionText = [
		`Mission: ${data.missionName}${where ? ` (${where})` : ""}`,
		`Squad, ${squad.length} of ${max}: ${squad.join(", ")}`,
	].join("\n");

	const body = parts([
		hero({
			kicker: "Squad invite",
			sub: [
				{ b: data.inviterName },
				` wants you on their squad, ${name}. The upgrade station is stocked and there is room for one more Heavy. Or whoever you are.`,
			],
			title: "You've been called up",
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
							"dark"
						)
					: {
							html: `<tr><td class="px" style="padding:0 40px 16px 40px">${missionHtml}</td></tr>`,
							text: missionText,
						},
			]),
			{ form: "Squad orders", stamp: "Open" }
		),
		button("Join the squad", join, "dark", { top: 4, variant: "red" }),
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
