import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { MessageCircleIcon } from "lucide-react";

import { AISearchPanel, AISearchTrigger } from "@/components/ai/search";
import { AISearch } from "@/components/ai/search-context";
import { DrawerEscape } from "@/components/drawer-escape";
import { HashEntries } from "@/components/hash-entries";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { baseOptions, UPDATE_PAGE } from "@/lib/layout.shared";
import { isAskAIEnabled } from "@/lib/shared";
import { source } from "@/lib/source";

/*
 * The renown.tf header sits above Fumadocs' docs grid; global.css hands its
 * height to the grid as --fd-banner-height so the sidebar and TOC stick under
 * it. The footer follows the grid. The foot of the sidebar holds the gold
 * ticket to the major update page, so it is one tap away on a phone too.
 */
export default function Layout({ children }: LayoutProps<"/docs">) {
	return (
		<>
			<SiteHeader />
			<DocsLayout
				sidebar={{
					footer: (
						<a className="rn-side-update" href={UPDATE_PAGE.href}>
							<small>{UPDATE_PAGE.label}</small>
							<b>{UPDATE_PAGE.name}</b>
						</a>
					),
				}}
				tree={source.getPageTree()}
				{...baseOptions()}
			>
				<DrawerEscape />
				<HashEntries />
				{/* Shown only when the docs service has an OpenRouter key. */}
				{isAskAIEnabled() ? (
					<AISearch>
						<AISearchPanel />
						<AISearchTrigger
							className="rn-btn rn-btn--sm rn-ask"
							position="float"
						>
							<MessageCircleIcon aria-hidden="true" />
							Ask AI
						</AISearchTrigger>
					</AISearch>
				) : null}

				{children}
			</DocsLayout>
			<SiteFooter />
		</>
	);
}
