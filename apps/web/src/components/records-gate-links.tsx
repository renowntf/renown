"use client";

// The Records and Stats text links of pages the server renders once (the 404
// page): each appears only while its page is open (board-gate.tsx).

import Link from "next/link";

import { useWayIn } from "./board-gate";

const LINKS = [
	{ href: "/records", label: "Records" },
	{ href: "/stats", label: "Stats" },
] as const;

function GateLink({
	className,
	href,
	label,
}: {
	className: string;
	href: (typeof LINKS)[number]["href"];
	label: string;
}) {
	return useWayIn(href) ? (
		<Link className={className} href={href}>
			{label}
		</Link>
	) : null;
}

export function RecordsGateLinks({ className }: { className: string }) {
	return LINKS.map((link) => (
		<GateLink className={className} key={link.href} {...link} />
	));
}
