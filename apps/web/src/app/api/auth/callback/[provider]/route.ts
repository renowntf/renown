import { env } from "@renown/env/web";

// renown.tf/api/auth/callback/<github|discord>: where GitHub and Discord send
// a merc back after Link on the account page. The OAuth apps are registered
// with this address on the site, while Better Auth runs on the API, so this
// hands the same query on to the API's callback, which links the account and
// sends the merc back to /account. Any other provider is not found.

export const dynamic = "force-dynamic";

const PROVIDERS = new Set(["github", "discord"]);

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ provider: string }> }
): Promise<Response> {
	const { provider } = await params;
	if (!PROVIDERS.has(provider)) {
		return new Response("Not found", { status: 404 });
	}
	const target = new URL(
		`/api/auth/callback/${provider}`,
		env.NEXT_PUBLIC_SERVER_URL
	);
	target.search = new URL(request.url).search;
	return new Response(null, {
		headers: {
			"Cache-Control": "no-store",
			Location: target.toString(),
			"Referrer-Policy": "no-referrer",
		},
		status: 307,
	});
}
