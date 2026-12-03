// The cache headers of the portal reads (portal*.ts).

/** An answer for one signed-in account: no cache may keep it. */
export const PRIVATE = { "Cache-Control": "private, no-store" } as const;

/** The same answer for every visitor: shared caches may hold it briefly. */
export const PUBLIC_BRIEF = {
	"Cache-Control": "public, max-age=30, stale-while-revalidate=60",
} as const;
