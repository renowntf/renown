import { Accordion, Accordions } from "fumadocs-ui/components/accordion";
import { File, Files, Folder } from "fumadocs-ui/components/files";
import { ImageZoom } from "fumadocs-ui/components/image-zoom";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { TypeTable } from "fumadocs-ui/components/type-table";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps } from "react";

import {
	Faces,
	Facts,
	Flow,
	Infobox,
	InShort,
	PageHero,
	PicCard,
	PicCards,
} from "@/components/field-guide";
import { HudMap } from "@/components/hud-map";
import { Mermaid } from "@/components/mermaid";
import {
	ModePlan as ModePlanPicture,
	ModePlans as ModePlanPictures,
} from "@/components/mode-plan";
import { SiteCard, SiteLink } from "@/components/site-link";

/** The pictures use the art renown.tf serves. */
const SITE = "https://renown.tf";

/** One playlist's run as a picture, under its name. */
function ModePlan({ mode }: { mode: string }) {
	return <ModePlanPicture assets={SITE} mode={mode} title />;
}

/** Every playlist's run as a picture. */
function ModePlans() {
	return <ModePlanPictures assets={SITE} />;
}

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
		// renown.tf and the manual stay in this tab (components/site-link.tsx).
		a: SiteLink,
		Card: SiteCard,
		Faces,
		Facts,
		File,
		Files,
		Flow,
		Folder,
		HudMap,
		Infobox,
		InShort,
		img: ZoomImage,
		Mermaid,
		ModePlan,
		ModePlans,
		PageHero,
		PicCard,
		PicCards,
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
