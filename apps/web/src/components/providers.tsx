"use client";

import { MusicBox } from "./music-box";
import { SoundBoard } from "./sound-board";
import { ThemeProvider } from "./theme-provider";
import { ToastLayer } from "./toast-layer";

export default function Providers({ children }: { children: React.ReactNode }) {
	return (
		<ThemeProvider
			attribute="class"
			defaultTheme="system"
			disableTransitionOnChange
			enableSystem
		>
			{children}
			<SoundBoard />
			<MusicBox />
			<ToastLayer />
		</ThemeProvider>
	);
}
