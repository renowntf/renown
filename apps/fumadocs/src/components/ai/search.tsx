"use client";
import { cn } from "cnfast";
import { X } from "lucide-react";
import { type ComponentProps, useCallback, useState } from "react";
import { flushSync } from "react-dom";

import { useBackCloses, usePhone } from "@/lib/back-closes";
import { useKeyboardRoom } from "@/lib/keyboard-room";

import { roundButton } from "./round-button";
import { useAISearchContext, useHotKey } from "./search-context";
import { AISearchInput, AISearchInputActions } from "./search-input";
import { AISearchPanelList } from "./search-messages";

// The Ask AI panel: the button that opens it, and the panel beside the docs
// (a dialog on narrow screens, a bottom drawer on a phone: the rn-ask-*
// classes, styles/drawers.css). The chat state is in search-context.tsx.

// The header and the question box are the same raised plate.
const plate =
	"rounded-xl border bg-fd-secondary text-fd-secondary-foreground shadow-sm";

export function AISearchPanelHeader({
	className,
	...props
}: ComponentProps<"div">) {
	const { setOpen } = useAISearchContext();
	const closePanel = useCallback(() => setOpen(false), [setOpen]);

	return (
		<div
			className={cn("sticky top-0 flex items-start gap-2", plate, className)}
			{...props}
		>
			<div className="flex-1 px-3 py-2">
				<p className="mb-2 font-medium text-sm">AI Chat</p>
				<p className="text-fd-muted-foreground text-xs">
					AI can be inaccurate, please verify the answers.
				</p>
			</div>

			<button
				aria-label="Close"
				className={roundButton({
					className: "text-fd-muted-foreground",
					color: "ghost",
					size: "icon-sm",
				})}
				onClick={closePanel}
				tabIndex={-1}
				type="button"
			>
				<X />
			</button>
		</div>
	);
}

export function AISearchTrigger({
	position = "default",
	className,
	...props
}: ComponentProps<"button"> & { position?: "default" | "float" }) {
	const { open, setOpen } = useAISearchContext();
	const toggleOpen = useCallback(() => setOpen(!open), [open, setOpen]);

	return (
		<button
			className={cn(
				position === "float" && [
					"fixed inset-e-[calc(--spacing(4)+var(--removed-body-scroll-bar-size,0px))] bottom-4 z-20 w-24 gap-3 shadow-lg transition-[translate,opacity]",
					open && "translate-y-10 opacity-0",
				],
				className
			)}
			data-state={open ? "open" : "closed"}
			onClick={toggleOpen}
			{...props}
			type="button"
		>
			{props.children}
		</button>
	);
}

export function AISearchPanel() {
	const { open, setOpen } = useAISearchContext();
	const [actualOpen, setActualOpen] = useState(open);
	const closePanel = useCallback(() => setOpen(false), [setOpen]);
	const handleAnimationEnd = useCallback(() => {
		if (!open) {
			flushSync(() => setActualOpen(false));
		}
	}, [open]);
	useHotKey();
	useKeyboardRoom(open);
	useBackCloses(usePhone() && open, closePanel);

	if (open && !actualOpen) {
		setActualOpen(open);
	}

	return (
		<>
			<style>
				{`
        @keyframes ask-ai-open {
          from {
            translate: 100% 0;
          }
          to {
            translate: 0 0;
          }
        }
        @keyframes ask-ai-close {
          from {
            width: var(--ai-chat-width);
          }
          to {
            width: 0px;
          }
        }`}
			</style>
			{actualOpen ? (
				<button
					aria-label="Close AI search"
					className={cn(
						"rn-ask-tint fixed inset-0 z-30 border-0 bg-fd-overlay p-0 backdrop-blur-xs lg:hidden",
						open ? "animate-fd-fade-in" : "animate-fd-fade-out"
					)}
					onAnimationEnd={handleAnimationEnd}
					onClick={closePanel}
					type="button"
				/>
			) : null}
			{actualOpen ? (
				<div
					className={cn(
						"rn-ask-panel z-30 overflow-hidden bg-fd-card text-fd-card-foreground [--ai-chat-width:400px] 2xl:[--ai-chat-width:460px]",
						"max-lg:fixed max-lg:inset-x-2 max-lg:inset-y-4 max-lg:rounded-2xl max-lg:border max-lg:shadow-xl",
						"lg:sticky lg:top-0 lg:in-[#nd-notebook-layout]:col-start-5 lg:in-[#nd-notebook-layout]:row-span-full lg:ms-auto lg:h-dvh lg:border-s lg:in-[#nd-docs-layout]:[grid-area:toc]",
						open
							? "animate-fd-dialog-in lg:animate-[ask-ai-open_200ms]"
							: "animate-fd-dialog-out lg:animate-[ask-ai-close_200ms]"
					)}
					data-state={open ? "open" : "closed"}
					onAnimationEnd={handleAnimationEnd}
				>
					<div className="rn-ask-panel__body flex size-full flex-col p-2 lg:w-(--ai-chat-width) lg:p-3">
						<AISearchPanelHeader />
						<AISearchPanelList className="flex-1" />
						<div className={cn(plate, "has-focus-visible:shadow-md")}>
							<AISearchInput />
							<div className="flex items-center gap-1.5 p-1 empty:hidden">
								<AISearchInputActions />
							</div>
						</div>
					</div>
				</div>
			) : null}
		</>
	);
}
