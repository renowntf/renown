"use client";

import { Toaster } from "@renown/ui/components/sonner";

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
			{/* On a phone, toasts sit above the bottom tab bar. */}
			<Toaster mobileOffset={{ bottom: 88 }} richColors />
		</ThemeProvider>
	);
}
