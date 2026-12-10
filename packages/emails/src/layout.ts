// The frame every Renown email shares: the dark timber page, the header with
// the Renown emblem, the menu panel the blocks sit on, and the footer with
// the reason and the fan project line. Lifecycle mail (`shell`) adds the
// unsubscribe and preference links; account and security mail
// (`accountShell`) cannot be turned off, so it links the security page.

import {
	asset,
	C,
	esc,
	FONT_BODY,
	FONT_HEAD,
	host,
	link,
	type Part,
	securityLink,
} from "./kit";
import type { AccountEmailContext, EmailContext, RenderedEmail } from "./types";

export interface ShellOptions {
	/** The body rows, already rendered. */
	body: Part;
	preheader: string;
	/** One sentence: why this person got this email. */
	reason: string;
	subject: string;
	/** Orange label in the header, right side: "Mann vs. Machine", "Receipt". */
	tag: string;
}

/** Characters that pad the preheader so clients do not pull body text in. */
const PREHEADER_PAD = "&#8199;&#65279;&#847; ".repeat(40);

/** The footer's links and lines: HTML for the page, text for the twin. */
interface FooterLinks {
	/** Footer link row, as HTML anchors joined by separators. */
	html: string;
	/** Optional extra line under the reason (HTML-safe already). */
	note?: string;
	/** The same links, one "Label: URL" per line. */
	text: string[];
}

const LINK_STYLE = `color:${C.orange};text-decoration:underline`;
const SEPARATOR = "&nbsp;&nbsp;|&nbsp;&nbsp;";
const FAN_LINE =
	"Renown is a fan project, not affiliated with Valve. Team Fortress 2 and Mann vs. Machine are trademarks of Valve Corporation.";
const ACCOUNT_NOTE =
	"This is an account security email, so it comes even if you turned other Renown emails off.";

function anchor(href: string, label: string): string {
	return `<a href="${esc(href)}" target="_blank" style="${LINK_STYLE}">${esc(label)}</a>`;
}

/** Lifecycle mail: an opt-out the reader controls. */
export function shell(opts: ShellOptions, ctx: EmailContext): RenderedEmail {
	const home = link(ctx, "/");
	return frame(opts, ctx, {
		html: [
			anchor(ctx.unsubscribeUrl, "Unsubscribe"),
			anchor(ctx.preferencesUrl, "Email preferences"),
			anchor(home, host(ctx)),
		].join(SEPARATOR),
		text: [
			`Unsubscribe: ${ctx.unsubscribeUrl}`,
			`Email preferences: ${ctx.preferencesUrl}`,
		],
	});
}

/** Account and security mail: always sent, so no unsubscribe. */
export function accountShell(
	opts: ShellOptions,
	ctx: AccountEmailContext,
	footer: { security: boolean } = { security: true }
): RenderedEmail {
	const home = link(ctx, "/");
	const security = securityLink(ctx);
	const homeLink = anchor(home, host(ctx));
	return frame(opts, ctx, {
		html: footer.security
			? [anchor(security, "Security settings"), homeLink].join(SEPARATOR)
			: homeLink,
		note: esc(ACCOUNT_NOTE),
		text: footer.security
			? [ACCOUNT_NOTE, `Security settings: ${security}`]
			: [ACCOUNT_NOTE, `Renown: ${home}`],
	});
}

function frame(
	opts: ShellOptions,
	ctx: AccountEmailContext,
	links: FooterLinks
): RenderedEmail {
	const home = link(ctx, "/");
	const logo = asset(ctx, "/icons/manifest-icon-512.png");
	const fontUrl = asset(ctx, "/assets/tf2/tf2-build.ttf");
	const header = `<tr><td bgcolor="${C.timber}" style="background-color:${C.timber};padding:0 0 14px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="56" valign="middle" style="width:56px;padding:0 12px 0 0"><a href="${esc(home)}" target="_blank"><img src="${esc(logo)}" width="56" height="56" alt="Renown" style="display:block;width:56px;height:56px;border:0"></a></td>
<td valign="middle"><a href="${esc(home)}" target="_blank" class="h" style="font-family:${FONT_HEAD};font-size:30px;line-height:32px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.plateHi};text-decoration:none">Renown</a><div style="font-family:${FONT_BODY};font-size:10px;line-height:14px;letter-spacing:1px;text-transform:uppercase;color:${C.muted}">Mann vs. Machine, kept on record</div></td>
<td align="right" valign="middle" style="font-family:${FONT_BODY};font-size:11px;line-height:14px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.orange};white-space:nowrap">${esc(opts.tag)}</td>
</tr></table></td></tr>`;

	const body = `<tr><td bgcolor="${C.panel}" style="background-color:${C.panel};border:1px solid ${C.panelEdge};border-top:4px solid ${C.red}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${opts.body.html}<tr><td style="height:12px;line-height:12px;font-size:1px">&nbsp;</td></tr></table></td></tr>`;

	const address = ctx.mailingAddress ? `<br>${esc(ctx.mailingAddress)}` : "";
	const note = links.note
		? `<p style="margin:0 0 10px 0;color:${C.muted}">${links.note}</p>`
		: "";
	const footer = `<tr><td class="px" bgcolor="${C.timber}" style="background-color:${C.timber};padding:22px 32px 8px 32px;font-family:${FONT_BODY};font-size:11px;line-height:17px;color:${C.faint}">
<p style="margin:0 0 10px 0;color:${C.muted}">${esc(opts.reason)}</p>
${note}<p style="margin:0 0 10px 0">${links.html}</p>
<p style="margin:0">${FAN_LINE}${address}</p>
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
		...links.text,
		FAN_LINE,
		ctx.mailingAddress ?? "",
	]
		.filter((line) => line.length > 0)
		.join("\n\n");

	return { html, preheader: opts.preheader, subject: opts.subject, text };
}
