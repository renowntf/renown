// "Host a Renown server" opens Alchemy hosting with the game, mode and
// referral filled in. While the public flag is off the button is not rendered
// at all, so nobody sees a link to a service that is not open yet.

import { env } from "@renown/env/web";

import { type AlchemyHostingConfig, alchemyDeployUrl } from "../lib/alchemy-hosting";
import { linkTarget } from "../lib/site";

const ENV_CONFIG: AlchemyHostingConfig = {
	baseUrl: env.NEXT_PUBLIC_ALCHEMY_URL,
	hosting: env.NEXT_PUBLIC_ALCHEMY_HOSTING,
};

export function HostServerButton({
	className = "rn-btn rn-btn--sm",
	config = ENV_CONFIG,
}: {
	className?: string;
	config?: AlchemyHostingConfig;
}) {
	const href = alchemyDeployUrl(config);
	if (!href) {
		return null;
	}
	return (
		<a
			className={className}
			data-testid="host-server-button"
			href={href}
			{...linkTarget(href)}
		>
			Host a Renown server
		</a>
	);
}
