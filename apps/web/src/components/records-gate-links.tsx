"use client";

// The Records text link of pages the server renders once (the 404 page): it
// appears only while the page is open (board-gate.tsx). Stats is part of
// Records since 12 Dec 2026.

import Link from "next/link";

import { useWayIn } from "./board-gate";

const LINKS = [{ href: "/records", label: "Records" }] as const;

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
