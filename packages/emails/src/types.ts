// Shared shapes for every Renown email. The templates import nothing, so the
// sender (server, queue worker, preview tool) can call them anywhere. Only the
// examples read one file of game-data: the season config, for the season's
// name.

/** Everything a template needs that is not about the email's own subject. */
export interface EmailContext {
	/** The site root, no trailing slash needed: "https://renown.tf". */
	siteUrl: string;
	/** One-click unsubscribe for this recipient. Shown in every footer. */
	unsubscribeUrl: string;
	/** Where the recipient picks which emails they get. */
	preferencesUrl: string;
	/** The merc's name as shown on the site. Falls back to "merc". */
	recipientName?: string | null;
	/** Optional postal line for the footer, if the sender needs one by law. */
	mailingAddress?: string | null;
}

/** What every template returns. Send `html` and `text` together. */
export interface RenderedEmail {
	subject: string;
	/** The hidden line inbox lists show after the subject. */
	preheader: string;
	html: string;
	text: string;
}

export type EmailTemplate<Data> = (
	data: Data,
	ctx: EmailContext
) => RenderedEmail;

/** TF2 item qualities, for item names. */
export type ItemQuality =
	| "unique"
	| "strange"
	| "unusual"
	| "genuine"
	| "normal";

/** Achievement coin metals, lowest to highest. Matches @renown/game-data. */
export type CoinTier = "gravel" | "bronze" | "silver" | "australium";

/** The nine classes, as used in asset file names (class-<id>.png). */
export type TfClass =
	| "scout"
	| "soldier"
	| "pyro"
	| "demoman"
	| "heavy"
	| "engineer"
	| "medic"
	| "sniper"
	| "spy";
