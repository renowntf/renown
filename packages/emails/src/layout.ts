// The frame every Renown email shares: the dark timber page, the header with
// the Renown emblem, the menu panel the blocks sit on, and the footer with
// the reason, the unsubscribe link and the fan project line.

import {
	asset,
	C,
	esc,
	FONT_BODY,
	FONT_HEAD,
	host,
	link,
	type Part,
} from "./kit";
import type { EmailContext, RenderedEmail } from "./types";

export interface ShellOptions {
	subject: string;
	preheader: string;
	/** Orange label in the header, right side: "Mann vs. Machine", "Receipt". */
	tag: string;
	/** The body rows, already rendered. */
	body: Part;
	/** One sentence: why this person got this email. */
	reason: string;
}

/** Characters that pad the preheader so clients do not pull body text in. */
const PREHEADER_PAD = "&#8199;&#65279;&#847; ".repeat(40);

export function shell(opts: ShellOptions, ctx: EmailContext): RenderedEmail {
	const home = link(ctx, "/");
	const logo = asset(ctx, "/icons/manifest-icon-512.png");
	const fontUrl = asset(ctx, "/assets/tf2/tf2-build.ttf");
	const unsubscribe = esc(ctx.unsubscribeUrl);
	const preferences = esc(ctx.preferencesUrl);

	const header = `<tr><td bgcolor="${C.timber}" style="background-color:${C.timber};padding:0 0 14px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="56" valign="middle" style="width:56px;padding:0 12px 0 0"><a href="${esc(home)}" target="_blank"><img src="${esc(logo)}" width="56" height="56" alt="Renown" style="display:block;width:56px;height:56px;border:0"></a></td>
<td valign="middle"><a href="${esc(home)}" target="_blank" class="h" style="font-family:${FONT_HEAD};font-size:30px;line-height:32px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.plateHi};text-decoration:none">Renown</a><div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;letter-spacing:1px;text-transform:uppercase;color:${C.muted}">Mann vs. Machine, kept on record</div></td>
<td align="right" valign="middle" style="font-family:${FONT_BODY};font-size:11px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.orange};white-space:nowrap">${esc(opts.tag)}</td>
</tr></table></td></tr>`;

	const body = `<tr><td bgcolor="${C.panel}" style="background-color:${C.panel};border:1px solid ${C.panelEdge};border-top:4px solid ${C.red}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${opts.body.html}<tr><td style="height:12px;line-height:12px;font-size:1px">&nbsp;</td></tr></table></td></tr>`;

	const address = ctx.mailingAddress ? `<br>${esc(ctx.mailingAddress)}` : "";
	const footer = `<tr><td class="px" bgcolor="${C.timber}" style="background-color:${C.timber};padding:22px 32px 8px 32px;font-family:${FONT_BODY};font-size:11px;line-height:17px;color:${C.faint}">
<p style="margin:0 0 10px 0;color:${C.muted}">${esc(opts.reason)}</p>
<p style="margin:0 0 10px 0"><a href="${unsubscribe}" target="_blank" style="color:${C.orange};text-decoration:underline">Unsubscribe</a>&nbsp;&nbsp;|&nbsp;&nbsp;<a href="${preferences}" target="_blank" style="color:${C.orange};text-decoration:underline">Email preferences</a>&nbsp;&nbsp;|&nbsp;&nbsp;<a href="${esc(home)}" target="_blank" style="color:${C.orange};text-decoration:underline">${esc(host(ctx))}</a></p>
<p style="margin:0">Renown is a fan project, not affiliated with Valve. Team Fortress 2 and Mann vs. Machine are trademarks of Valve Corporation.${address}</p>
</td></tr>`;

	const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(opts.subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><style>.h,.h a{font-family:Impact,'Arial Narrow',Arial,sans-serif !important}body,td,p{font-family:Verdana,Geneva,sans-serif}</style><![endif]-->
<style>
@media screen{@font-face{font-family:'TF2 Build';src:url('${esc(fontUrl)}') format('truetype');font-weight:normal;font-style:normal}}
body{margin:0;padding:0;width:100%;background-color:${C.timber}}
table{border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt}
img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}
a{text-decoration:underline}
@media only screen and (max-width:620px){
.wrap{width:100% !important;max-width:100% !important}
.px{padding-left:18px !important;padding-right:18px !important}
.pp{padding-left:16px !important;padding-right:16px !important}
.pi{padding-left:12px !important;padding-right:12px !important}
.sheet{padding-left:8px !important;padding-right:8px !important}
.stack{display:block !important;width:100% !important;max-width:100% !important;padding-right:0 !important;box-sizing:border-box}
.h1{font-size:32px !important;line-height:34px !important}
.stat{font-size:24px !important;line-height:26px !important}
.btn{width:100% !important}
.btn a{display:block !important}
.hide-sm{display:none !important}
}
</style>
</head>
<body bgcolor="${C.timber}" style="margin:0;padding:0;width:100%;background-color:${C.timber}">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${C.timber};opacity:0">${esc(opts.preheader)}${PREHEADER_PAD}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.timber}" style="background-color:${C.timber}"><tr><td align="center" style="padding:22px 10px 28px 10px">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px">
${header}
${body}
${footer}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`;

	const text = [
		`RENOWN | ${opts.tag.toUpperCase()}`,
		opts.body.text,
		"--",
		opts.reason,
		`Unsubscribe: ${ctx.unsubscribeUrl}`,
		`Email preferences: ${ctx.preferencesUrl}`,
		"Renown is a fan project, not affiliated with Valve. Team Fortress 2 and Mann vs. Machine are trademarks of Valve Corporation.",
		ctx.mailingAddress ?? "",
	]
		.filter((line) => line.length > 0)
		.join("\n\n");

	return { html, preheader: opts.preheader, subject: opts.subject, text };
}
