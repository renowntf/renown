import type { Tool, UIMessage } from "ai";

// The chat's message shape and its search tool, shared by the panel and /api/chat.

export type ChatUIMessage = UIMessage<
	never,
	{
		client: {
			location: string;
		};
	}
>;

export type SearchTool = Tool<{ query: string; limit: number }>;
