"use client";

import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { MessageSquare, X } from "lucide-react";
import {
	type FormEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
	useTransition,
} from "react";

import { submitDocsFeedback } from "./action";
import {
	type FeedbackResult,
	feedbackErrorText,
	MAX_MESSAGE_LENGTH,
} from "./common";

const PANEL_WIDTH = 320;
const MAX_SELECTION = 2000;

type Target = {
	blockId: string;
	blockText: string;
	excerpt: string;
	left: number;
	top: number;
};

function clean(text: string) {
	return text.replace(/\s+/g, " ").trim();
}

function blockOf(node: Node | null) {
	const element = node instanceof Element ? node : node?.parentElement;
	return element?.closest<HTMLElement>('[data-block="feedback"]') ?? null;
}

/** The selected paragraph or list item, positioned relative to `container`. */
function readTarget(container: HTMLElement): Target | null {
	const selection = window.getSelection();
	if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
		return null;
	}
	const excerpt = clean(selection.toString());
	if (!excerpt || excerpt.length > MAX_SELECTION) {
		return null;
	}
	const block = blockOf(selection.anchorNode);
	if (
		!block ||
		block !== blockOf(selection.focusNode) ||
		!container.contains(block) ||
		!block.id
	) {
		return null;
	}
	const range = selection.getRangeAt(0).getBoundingClientRect();
	const box = container.getBoundingClientRect();
	const maxLeft = Math.max(0, box.width - PANEL_WIDTH);
	const left = Math.min(
		Math.max(0, range.left - box.left + range.width / 2 - PANEL_WIDTH / 2),
		maxLeft
	);
	return {
		blockId: block.id,
		blockText: clean(block.innerText || block.textContent || "").slice(0, 4000),
		excerpt: excerpt.length > 160 ? `${excerpt.slice(0, 159)}...` : excerpt,
		left,
		top: range.bottom - box.top + 8,
	};
}

/**
 * Select text in a paragraph or list item to send feedback about that block.
 * Blocks are marked at build time by remarkBlockId (see source.config.ts).
 */
export function BlockFeedback({ children }: { children: ReactNode }) {
	const containerRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const [target, setTarget] = useState<Target | null>(null);
	const [open, setOpen] = useState(false);
	const [message, setMessage] = useState("");
	const [status, setStatus] = useState<"idle" | "sent">("idle");
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	useEffect(() => {
		const container = containerRef.current;
		if (!container) {
			return;
		}
		let timer: number | undefined;

		function onSelectionEnd(event: Event) {
			if (panelRef.current?.contains(event.target as Node)) {
				return;
			}
			window.clearTimeout(timer);
			// Let the browser settle the selection first.
			timer = window.setTimeout(() => {
				if (open || !container) {
					return;
				}
				setTarget(readTarget(container));
				setStatus("idle");
				setError(null);
			}, 10);
		}
		function onPointerDown(event: PointerEvent) {
			if (panelRef.current?.contains(event.target as Node)) {
				return;
			}
			if (!open) {
				setTarget(null);
			}
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setOpen(false);
				setTarget(null);
			}
		}

		container.addEventListener("mouseup", onSelectionEnd);
		container.addEventListener("keyup", onSelectionEnd);
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			window.clearTimeout(timer);
			container.removeEventListener("mouseup", onSelectionEnd);
			container.removeEventListener("keyup", onSelectionEnd);
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	function close() {
		setOpen(false);
		setTarget(null);
		setMessage("");
		setError(null);
	}

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!(target && message.trim()) || isPending) {
			return;
		}
		startTransition(async () => {
			const result = await submitDocsFeedback({
				block: { id: target.blockId, text: target.blockText },
				message: message.trim(),
				url: window.location.href,
			}).catch((): FeedbackResult => ({ ok: false, reason: "failed" }));
			if (result.ok) {
				setStatus("sent");
				setMessage("");
				setError(null);
			} else {
				setError(feedbackErrorText(result));
			}
		});
	}

	return (
		<div className="relative" ref={containerRef}>
			{children}
			{target ? (
				<div
					className="not-prose absolute z-30 rounded-xl border bg-fd-popover text-fd-popover-foreground text-sm shadow-lg"
					ref={panelRef}
					style={{
						left: target.left,
						top: target.top,
						width: open ? PANEL_WIDTH : undefined,
					}}
				>
					{open ? (
						<div className="flex flex-col gap-2 p-3">
							<div className="flex items-start justify-between gap-2">
								<p className="line-clamp-2 text-fd-muted-foreground text-xs">
									"{target.excerpt}"
								</p>
								<button
									aria-label="Close"
									className={buttonVariants({
										color: "ghost",
										size: "icon-xs",
									})}
									onClick={close}
									type="button"
								>
									<X />
								</button>
							</div>
							{status === "sent" ? (
								<p>Thanks. We will take a look at this part.</p>
							) : (
								<form className="flex flex-col gap-2" onSubmit={submit}>
									<label className="sr-only" htmlFor="block-feedback-message">
										What is wrong or unclear here?
									</label>
									<textarea
										autoFocus
										className="w-full resize-y rounded-lg border bg-fd-background p-2 text-sm placeholder:text-fd-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fd-ring"
										id="block-feedback-message"
										maxLength={MAX_MESSAGE_LENGTH}
										onChange={(event) => setMessage(event.target.value)}
										placeholder="What is wrong or unclear here?"
										required
										rows={3}
										value={message}
									/>
									{error ? (
										<p className="text-red-500 text-xs" role="alert">
											{error}
										</p>
									) : null}
									<button
										className={buttonVariants({ color: "primary", size: "sm" })}
										disabled={isPending || !message.trim()}
										type="submit"
									>
										{isPending ? "Sending..." : "Send feedback"}
									</button>
								</form>
							)}
						</div>
					) : (
						<button
							className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-xs"
							onClick={() => setOpen(true)}
							type="button"
						>
							<MessageSquare aria-hidden="true" className="size-3.5" />
							Feedback on this part
						</button>
					)}
				</div>
			) : null}
		</div>
	);
}
