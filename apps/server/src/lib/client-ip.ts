import type { AppContext } from "../http";

/** The client IP as the edge proxy reports it, used only as a limiter key. */
export function clientIp(c: AppContext): string {
	const real = c.req.header("x-real-ip")?.trim();
	if (real) {
		return real;
	}
	const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
	return forwarded || "unknown";
}
