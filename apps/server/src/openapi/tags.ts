// The tags of the published API, in the order the reference lists them.
// Each one has its file of operations in ./operations.

export const TAGS = [
	{
		description:
			"Whether the API is up, and this document. No session needed, safe to cache.",
		name: "Status",
	},
	{
		description:
			"The lobby every visitor sees and the queue a signed-in player waits in, with their matchmaking settings.",
		name: "Queue",
	},
	{
		description:
			"Parties of Steam friends: invites, requests, the leader's playlist pick and queueing together.",
		name: "Party",
	},
] as const;

export type TagName = (typeof TAGS)[number]["name"];
