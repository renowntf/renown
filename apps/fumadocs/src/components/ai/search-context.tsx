"use client";
import { type UseChatHelpers, useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
	createContext,
	type ReactNode,
	use,
	useEffect,
	useEffectEvent,
	useMemo,
	useState,
} from "react";

import type { ChatUIMessage } from "./search-types";

// The Ask AI state: whether the panel is open, and the one chat behind it.

const Context = createContext<{
	open: boolean;
	setOpen: (open: boolean) => void;
	chat: UseChatHelpers<ChatUIMessage>;
} | null>(null);

export function AISearch({ children }: { children: ReactNode }) {
	const [open, setOpen] = useState(false);
	const chat = useChat<ChatUIMessage>({
		id: "search",
		transport: new DefaultChatTransport({
			api: "/api/chat",
		}),
	});

	return (
		<Context value={useMemo(() => ({ chat, open, setOpen }), [chat, open])}>
			{children}
		</Context>
	);
}

export function useAISearchContext() {
	const context = use(Context);
	if (context === null) {
		throw new Error("AI search components must be rendered inside <AISearch>.");
	}
	return context;
}

export function useChatContext() {
	return useAISearchContext().chat;
}

// Escape closes the panel, Ctrl or Cmd and / opens it.
export function useHotKey() {
	const { open, setOpen } = useAISearchContext();

	const onKeyPress = useEffectEvent((e: KeyboardEvent) => {
		if (e.key === "Escape" && open) {
			setOpen(false);
			e.preventDefault();
		}

		if (e.key === "/" && (e.metaKey || e.ctrlKey) && !open) {
			setOpen(true);
			e.preventDefault();
		}
	});

	useEffect(() => {
		window.addEventListener("keydown", onKeyPress);
		return () => window.removeEventListener("keydown", onKeyPress);
	}, []);
}
