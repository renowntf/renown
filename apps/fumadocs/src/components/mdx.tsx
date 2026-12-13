import { Accordion, Accordions } from "fumadocs-ui/components/accordion";
import { File, Files, Folder } from "fumadocs-ui/components/files";
import { ImageZoom } from "fumadocs-ui/components/image-zoom";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { TypeTable } from "fumadocs-ui/components/type-table";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps } from "react";

import { HudMap } from "@/components/hud-map";
import { Mermaid } from "@/components/mermaid";

/** Markdown images open full screen on click. */
function ZoomImage(props: ComponentProps<"img">) {
	return <ImageZoom {...(props as ComponentProps<typeof ImageZoom>)} />;
}

/**
 * Components available in every docs page without an import. See
 * docs/internal/writing-docs.mdx (repo root) for how contributors use them.
 */
export function getMDXComponents(components?: MDXComponents) {
	return {
		...defaultMdxComponents,
		Accordion,
		Accordions,
		File,
		Files,
		Folder,
		HudMap,
		img: ZoomImage,
		Mermaid,
		Step,
		Steps,
		Tab,
		Tabs,
		TypeTable,
		...components,
	} satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
	type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
