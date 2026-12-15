import Link from "fumadocs-core/link";
import { Card, type CardProps } from "fumadocs-ui/components/card";
import type { ComponentProps } from "react";

import { leavesSite, linkTarget } from "@/lib/own-links";

/*
 * Links in the manual's pages and in Ask AI's answers. Fumadocs opens every
 * full address (https://...) in a new tab; here renown.tf and the manual
 * stay in this tab, so Back works both ways, and only a third-party site
 * opens a new one (lib/own-links.ts).
 */

const FULL_ADDRESS = /^\w+:|^\/\//;

/** A Markdown link: a path stays a client-side link; a full address takes
 * the target its host calls for. */
export function SiteLink({ href = "#", ...props }: ComponentProps<"a">) {
	if (!FULL_ADDRESS.test(href)) {
		return <Link href={href} {...props} />;
	}
	return <a href={href} {...props} {...linkTarget(href)} />;
}

/** Fumadocs' Card, with the same rule for its link. */
export function SiteCard(props: CardProps) {
	return (
		<Card {...props} external={props.href ? leavesSite(props.href) : false} />
	);
}
