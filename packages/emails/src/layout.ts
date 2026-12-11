// The one frame every Renown email shares: a Mann Co. letter on a warm page.
// A thin red rule on top, the Renown emblem and wordmark, the body, and a
// quiet footer under the letter with the reason, the links and the fan line.
//
// Light is the default and is written inline. A dark-mode block swaps each
// classed element to the timber desk colours, for apps that follow the
// system theme (Apple Mail, iOS, Outlook.com through data-ogsc/ogsb).
//
// Lifecycle mail (`shell`) has Unsubscribe and Email preferences in the
// footer. Account and security mail (`accountShell`) cannot be turned off,
// so it links the security page instead.

import {
	anchor,
	asset,
	C,
	DARK,
	esc,
	FONT_BODY,
	FONT_HEAD,
	FONT_LABEL,
	gameColourRules,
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
	/** Small label in the header, right side: "Receipt", "Security". */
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

const SEPARATOR = "&nbsp;&nbsp;&middot;&nbsp;&nbsp;";
export const FAN_LINE =
	"Renown is a fan project, not affiliated with Valve. Team Fortress 2 and Mann vs. Machine are trademarks of Valve Corporation.";
export const ACCOUNT_NOTE =
	"This is an account security email, so it comes even if you turned other Renown emails off.";
/** Marks the shared frame, so tests can tell every email uses it. */
export const LAYOUT_MARK = "renown-letter";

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

/** The dark-mode rules for one selector prefix ("" or "[data-ogsc] "). */
function darkRules(p: string): string {
	return [
		`${p}.bg-page{background-color:${DARK.page} !important}`,
		`${p}.bg-card{background-color:${DARK.card} !important;border-color:${DARK.line} !important}`,
		`${p}.bg-box{background-color:${DARK.box} !important;border-color:${DARK.line} !important}`,
		`${p}.t-head{color:${DARK.head} !important}`,
		`${p}.t-ink{color:${DARK.ink} !important}`,
		`${p}.t-soft{color:${DARK.soft} !important}`,
		`${p}.t-muted{color:${DARK.muted} !important}`,
		`${p}.t-red,${p}.lnk{color:${DARK.link} !important}`,
		`${p}.bd{border-color:${DARK.line} !important}`,
		`${p}.hr{background-color:${DARK.line} !important}`,
		`${p}.trk{background-color:${DARK.track} !important}`,
		gameColourRules(p),
	].join("\n");
}

function frame(
	opts: ShellOptions,
	ctx: AccountEmailContext,
	links: FooterLinks
): RenderedEmail {
	const home = link(ctx, "/");
	const logo = asset(ctx, "/icons/manifest-icon-512.png");
	const buildFont = asset(ctx, "/assets/tf2/tf2-build.ttf");
	const labelFont = asset(ctx, "/assets/tf2/tf2-secondary.ttf");

	const header = `<tr><td class="px" style="padding:26px 40px 22px 40px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="34" valign="middle" style="width:34px;padding:0 10px 0 0"><a href="${esc(home)}" target="_blank"><img src="${esc(logo)}" width="34" height="34" alt="Renown" style="display:block;width:34px;height:34px;border:0"></a></td>
<td valign="middle"><a href="${esc(home)}" target="_blank" class="t-head" style="font-family:${FONT_HEAD};font-size:20px;line-height:24px;font-weight:bold;letter-spacing:1px;color:${C.head};text-decoration:none">Renown</a></td>
<td align="right" valign="middle" class="t-muted" style="font-family:${FONT_LABEL};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.muted};white-space:nowrap">${esc(opts.tag)}</td>
</tr></table></td></tr>`;

	const card = `<tr><td class="bg-card" bgcolor="${C.card}" style="background-color:${C.card};border:1px solid ${C.line};border-top:4px solid ${C.red};border-radius:10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${header}${opts.body.html}<tr><td style="height:18px;line-height:18px;font-size:1px">&nbsp;</td></tr></table></td></tr>`;

	const address = ctx.mailingAddress ? `<br>${esc(ctx.mailingAddress)}` : "";
	const note = links.note
		? `<p style="margin:0 0 10px 0">${links.note}</p>`
		: "";
	const footer = `<tr><td class="px t-muted" style="padding:22px 40px 0 40px;font-family:${FONT_BODY};font-size:12px;line-height:19px;color:${C.muted}">
<p style="margin:0 0 10px 0">${esc(opts.reason)}</p>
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
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><style>body,td,p,a,h1,div,span{font-family:Verdana,Geneva,sans-serif !important}</style><![endif]-->
<style>
@media screen{
@font-face{font-family:'TF2 Build';src:url('${esc(buildFont)}') format('truetype');font-weight:100 900;font-style:normal}
@font-face{font-family:'TF2 Secondary';src:url('${esc(labelFont)}') format('truetype');font-weight:100 900;font-style:normal}
}
:root{color-scheme:light dark;supported-color-schemes:light dark}
body{margin:0;padding:0;width:100%;background-color:${C.page}}
table{border-collapse:separate;mso-table-lspace:0pt;mso-table-rspace:0pt}
img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}
@media only screen and (max-width:620px){
.wrap{width:100% !important;max-width:100% !important}
.px{padding-left:22px !important;padding-right:22px !important}
.pi{padding-left:16px !important;padding-right:16px !important}
.stack{display:block !important;width:100% !important;max-width:100% !important;padding-right:0 !important;box-sizing:border-box}
.h1{font-size:23px !important;line-height:30px !important}
.stat{font-size:22px !important;line-height:26px !important}
.btn{width:100% !important}
.btn a{display:block !important}
.hide-sm{display:none !important}
.nw{white-space:normal !important}
}
@media (prefers-color-scheme:dark){
${darkRules("")}
}
${darkRules("[data-ogsc] ")}
${darkRules("[data-ogsb] ")}
</style>
</head>
<body class="bg-page ${LAYOUT_MARK}" bgcolor="${C.page}" style="margin:0;padding:0;width:100%;background-color:${C.page}">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;opacity:0">${esc(opts.preheader)}${PREHEADER_PAD}</div>
<table role="presentation" class="bg-page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background-color:${C.page}"><tr><td align="center" style="padding:28px 10px 36px 10px">
<!--[if mso]><table role="presentation" width="580" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="wrap" width="580" cellpadding="0" cellspacing="0" border="0" style="width:580px;max-width:580px">
${card}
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
