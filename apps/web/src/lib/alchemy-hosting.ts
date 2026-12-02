// Renown sends server owners to Alchemy hosting. The link exists only when
// NEXT_PUBLIC_ALCHEMY_HOSTING is "1" and NEXT_PUBLIC_ALCHEMY_URL is a web
// address. There is no default address, so nothing links out by accident.

export type AlchemyHostingConfig = {
	baseUrl?: string;
	hosting?: string;
};

/** The Alchemy deploy page for a Renown TF2 server, or null while hosting is off. */
export function alchemyDeployUrl({
	baseUrl,
	hosting,
}: AlchemyHostingConfig): string | null {
	if (hosting !== "1" || !baseUrl) {
		return null;
	}
	let base: URL;
	try {
		base = new URL(baseUrl);
	} catch {
		return null;
	}
	if (base.protocol !== "https:" && base.protocol !== "http:") {
		return null;
	}
	const path = base.pathname.replace(/\/+$/, "");
	const deploy = new URL(`${path}/deploy`, base.origin);
	deploy.searchParams.set("game", "tf2");
	deploy.searchParams.set("mode", "renown");
	deploy.searchParams.set("ref", "renown");
	return deploy.toString();
}
