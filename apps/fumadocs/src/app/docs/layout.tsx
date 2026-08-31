import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { MessageCircleIcon } from "lucide-react";

import {
	AISearch,
	AISearchPanel,
	AISearchTrigger,
} from "@/components/ai/search";
import { cn } from "@/lib/cn";
import { baseOptions } from "@/lib/layout.shared";
import { source } from "@/lib/source";

export default function Layout({ children }: LayoutProps<"/docs">) {
	return (
		<DocsLayout tree={source.getPageTree()} {...baseOptions()}>
			<AISearch>
				<AISearchPanel />
				<AISearchTrigger
					className={cn(
						buttonVariants({
							className: "rounded-2xl text-fd-muted-foreground",
							variant: "secondary",
						})
					)}
					position="float"
				>
					<MessageCircleIcon className="size-4.5" />
					Ask AI
				</AISearchTrigger>
			</AISearch>

			{children}
		</DocsLayout>
	);
}
