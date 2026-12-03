import type { Metadata } from "next";

import { GameJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import {
	pageMeta,
	SITE_DESCRIPTION,
	SITE_NAME,
	SITE_TAGLINE,
} from "@/lib/site";

export const metadata: Metadata = {
	...pageMeta({
		description: SITE_DESCRIPTION,
		path: "/",
		shareTitle: `${SITE_NAME}: ${SITE_TAGLINE}`,
		title: SITE_NAME,
	}),
	title: { absolute: `${SITE_NAME}: ${SITE_TAGLINE}` },
};

export default function Page() {
	return (
		<>
			<GameJsonLd />
			<RenownPortal />
		</>
	);
}
