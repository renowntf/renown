"use client";

import { OverlayLook } from "@renown/ui/components/drawer-frame";
import { useBackScroll } from "@renown/ui/hooks/use-back";

import { MusicBox } from "./music-box";
import { ScrollFades } from "./scroll-fades";
import { ReturnAfterSteam } from "./second-step/return-after-steam";
import { StepHost } from "./second-step/step-host";
import { SoundBoard } from "./sound-board";
import { ThemeProvider } from "./theme-provider";
import { ToastLayer } from "./toast-layer";
import { TraceCatcher } from "./trace/trace-catcher";

/** Back and Forward come back to the same place on the screen. */
function BackScroll() {
	useBackScroll(() =>
		document.querySelector<HTMLElement>("[data-screen-scroll]")
	);
	return null;
}

/** The site is drawn dark only, so the theme is dark whatever the device
 * asks for: a light one would turn the page white under the dark screens. */
export default function Providers({ children }: { children: React.ReactNode }) {
	return (
		<ThemeProvider
			attribute="class"
			defaultTheme="dark"
			disableTransitionOnChange
			enableSystem={false}
			forcedTheme="dark"
		>
			{/* Drawers and dropdowns are drawn at the end of the page, outside
			    .rn-app: they carry the class so the site's look reaches them
			    (styles/base/drawer.css). */}
			<OverlayLook drawer="rn-app rn-drawer" menu="rn-app rn-pop">
				{children}
				<StepHost />
			</OverlayLook>
			<BackScroll />
			<ReturnAfterSteam />
			<ScrollFades />
			<SoundBoard />
			<MusicBox />
			<ToastLayer />
			<TraceCatcher />
		</ThemeProvider>
	);
}
