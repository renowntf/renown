"use client";
import type { Tool, UIToolInvocation } from "ai";
import { cn } from "cnfast";
import { MessageCircleIcon, SearchIcon } from "lucide-react";
import { type ComponentProps, useEffect, useRef } from "react";

import { Markdown } from "../markdown";
import { useChatContext } from "./search-context";
import type { ChatUIMessage, SearchTool } from "./search-types";

// The chat itself: every message, its search calls, and the list that keeps the
// newest one in view.

const roleName: Record<string, string> = {
	assistant: "Field manual",
	user: "you",
};

export function AISearchPanelList({
	className,
	style,
	...props
}: ComponentProps<"div">) {
	const chat = useChatContext();
	const messages = chat.messages.filter((msg) => msg.role !== "system");

	return (
		<List
			className={cn("overscroll-contain py-4", className)}
			style={{
				maskImage:
					"linear-gradient(to bottom, transparent, white 1rem, white calc(100% - 1rem), transparent 100%)",
				...style,
			}}
			{...props}
		>
			{messages.length === 0 ? (
				<div className="flex size-full flex-col items-center justify-center gap-2 text-center text-fd-muted-foreground/80 text-sm">
					<MessageCircleIcon fill="currentColor" stroke="none" />
					<p>Start a new chat below.</p>
				</div>
			) : (
				<div className="flex flex-col gap-4 px-3">
					{chat.error ? (
						<div className="rounded-lg border bg-fd-secondary p-2 text-fd-secondary-foreground">
							<p className="mb-1 text-fd-muted-foreground text-xs">
								Request Failed: {chat.error.name}
							</p>
							<p className="text-sm">{chat.error.message}</p>
						</div>
					) : null}
					{messages.map((item) => (
						<Message key={item.id} message={item} />
					))}
				</div>
			)}
		</List>
	);
}

// Scrolls to the bottom whenever the content grows.
function List(props: Omit<ComponentProps<"div">, "dir">) {
	const containerRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		function callback(container: HTMLDivElement | null) {
			if (container === null) {
				return;
			}
			container.scrollTo({
				behavior: "instant",
				top: container.scrollHeight,
			});
		}

		const observer = new ResizeObserver(() => callback(containerRef.current));
		callback(containerRef.current);

		const element = containerRef.current?.firstElementChild;

		if (element) {
			observer.observe(element);
		}

		return () => {
			observer.disconnect();
		};
	}, []);

	return (
		<div
			ref={containerRef}
			{...props}
			className={cn(
				"fd-scroll-container flex min-w-0 flex-col overflow-y-auto",
				props.className
			)}
		>
			{props.children}
		</div>
	);
}

// The text of a message, and the search calls the assistant made for it.
function messageParts(message: ChatUIMessage) {
	let markdown = "";
	const searchCalls: UIToolInvocation<SearchTool>[] = [];

	for (const part of message.parts) {
		if (part.type === "text") {
			markdown += part.text;
			continue;
		}

		if (part.type.startsWith("tool-")) {
			const toolName = part.type.slice("tool-".length);
			const p = part as UIToolInvocation<Tool>;

			if (toolName !== "search" || !p.toolCallId) {
				continue;
			}
			searchCalls.push(p);
		}
	}
	return { markdown, searchCalls };
}

function Message({
	message,
	...props
}: { message: ChatUIMessage } & ComponentProps<"div">) {
	const { markdown, searchCalls } = messageParts(message);

	return (
		<div {...props}>
			<p
				className={cn(
					"mb-1 font-medium text-fd-muted-foreground text-sm",
					message.role === "assistant" && "text-fd-primary"
				)}
			>
				{roleName[message.role] ?? "unknown"}
			</p>
			<div className="prose text-sm">
				<Markdown text={markdown} />
			</div>

			{searchCalls.map((call) => (
				<div
					className="mt-3 flex flex-row items-center gap-2 rounded-lg border bg-fd-secondary p-2 text-fd-muted-foreground text-xs"
					key={call.toolCallId}
				>
					<SearchIcon className="size-4" />
					{call.state === "output-error" || call.state === "output-denied" ? (
						<p className="text-fd-error">
							{call.errorText ?? "Failed to search"}
						</p>
					) : (
						<p>
							{call.output
								? `${call.output.length} search results`
								: "Searching…"}
						</p>
					)}
				</div>
			))}
		</div>
	);
}
