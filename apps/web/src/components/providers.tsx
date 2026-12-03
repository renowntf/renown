"use client";

import { Toaster } from "@renown/ui/components/sonner";

import { MusicBox } from "./music-box";
import { SoundBoard } from "./sound-board";
import { ThemeProvider } from "./theme-provider";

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
			{/* On a phone, toasts sit above the bottom tab bar. */}
			{/* No richColors: its green and red fills cover the tan notice plate. */}
			<Toaster mobileOffset={{ bottom: 88 }} />
		</ThemeProvider>
	);
}
