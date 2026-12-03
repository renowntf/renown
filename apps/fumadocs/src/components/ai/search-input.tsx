"use client";
import { cn } from "cnfast";
import { Loader2, RefreshCw, Send } from "lucide-react";
import {
	type ChangeEvent,
	type ComponentProps,
	type KeyboardEvent as ReactKeyboardEvent,
	type SyntheticEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

import { roundButton } from "./round-button";
import { useChatContext } from "./search-context";

// The question box under the chat, and the Retry and Clear Chat buttons beside it.

const StorageKeyInput = "__ai_search_input";

export function AISearchInputActions() {
	const { messages, status, setMessages, regenerate } = useChatContext();
	const isLoading = status === "streaming";
	const retry = useCallback(() => regenerate(), [regenerate]);
	const clearMessages = useCallback(() => setMessages([]), [setMessages]);

	if (messages.length === 0) {
		return null;
	}

	return (
		<>
			{!isLoading && messages.at(-1)?.role === "assistant" && (
				<button
					className={roundButton({
						className: "gap-1.5",
						color: "secondary",
						size: "sm",
					})}
					onClick={retry}
					type="button"
				>
					<RefreshCw className="size-4" />
					Retry
				</button>
			)}
			<button
				className={roundButton({ color: "secondary", size: "sm" })}
				onClick={clearMessages}
				type="button"
			>
				Clear Chat
			</button>
		</>
	);
}

export function AISearchInput(props: ComponentProps<"form">) {
	const { status, sendMessage, stop } = useChatContext();
	const [input, setInput] = useState(
		() => localStorage.getItem(StorageKeyInput) ?? ""
	);
	const isLoading = status === "streaming" || status === "submitted";
	const onStart = useCallback(
		(e?: SyntheticEvent) => {
			e?.preventDefault();
			const message = input.trim();
			if (message.length === 0) {
				return;
			}

			sendMessage({
				parts: [
					{
						data: {
							location: location.href,
						},
						type: "data-client",
					},
					{
						text: message,
						type: "text",
					},
				],
				role: "user",
			});
			setInput("");
			localStorage.removeItem(StorageKeyInput);
		},
		[input, sendMessage]
	);
	const onChange = useCallback((e: ChangeEvent<HTMLTextAreaElement>) => {
		setInput(e.target.value);
		localStorage.setItem(StorageKeyInput, e.target.value);
	}, []);
	const onKeyDown = useCallback(
		(event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
			// keyCode 229: Safari fires `compositionend` before this keydown, `isComposing` is already false
			if (event.nativeEvent.isComposing || event.keyCode === 229) {
				return;
			}
			if (!event.shiftKey && event.key === "Enter") {
				onStart(event);
			}
		},
		[onStart]
	);

	useEffect(() => {
		if (isLoading) {
			document.getElementById("nd-ai-input")?.focus();
		}
	}, [isLoading]);

	return (
		<form
			{...props}
			className={cn("flex items-start pe-2", props.className)}
			onSubmit={onStart}
		>
			<Input
				autoFocus
				className="p-3"
				disabled={isLoading}
				onChange={onChange}
				onKeyDown={onKeyDown}
				placeholder={isLoading ? "AI is answering..." : "Ask a question"}
				value={input}
			/>
			{isLoading ? (
				<button
					className={roundButton({
						className: "mt-2 gap-2 transition-all",
						color: "secondary",
					})}
					key="bn"
					onClick={stop}
					type="button"
				>
					<Loader2 className="size-4 animate-spin text-fd-muted-foreground" />
					Abort Answer
				</button>
			) : (
				<button
					className={roundButton({
						className: "mt-2 transition-all",
						color: "primary",
					})}
					disabled={input.length === 0}
					key="bn"
					type="submit"
				>
					<Send className="size-4" />
				</button>
			)}
		</form>
	);
}

// A textarea that grows with its text: a hidden copy of the text sizes the grid cell.
function Input(props: ComponentProps<"textarea">) {
	const ref = useRef<HTMLDivElement>(null);
	const shared = cn("col-start-1 row-start-1", props.className);

	return (
		<div className="grid flex-1">
			<textarea
				id="nd-ai-input"
				{...props}
				className={cn(
					"resize-none bg-transparent placeholder:text-fd-muted-foreground focus-visible:outline-none",
					shared
				)}
			/>
			<div className={cn(shared, "invisible break-all")} ref={ref}>
				{`${props.value?.toString() ?? ""}\n`}
			</div>
		</div>
	);
}
