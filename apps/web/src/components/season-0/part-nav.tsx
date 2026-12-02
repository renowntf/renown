"use client";

// Season 0 page: the contents, pinned to the top once you scroll past the
// header. The part on screen is lit, and a thin bar shows how far down the
// page you are.

import { useEffect, useState } from "react";

export type NavPart = { id: string; label: string; number: number };

export function PartNav({ parts }: { parts: readonly NavPart[] }) {
	const [active, setActive] = useState<string | null>(null);
	const [progress, setProgress] = useState(0);

	useEffect(() => {
		const sections = parts
			.map((part) => document.getElementById(part.id))
			.filter((section): section is HTMLElement => section !== null);
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) {
						setActive(entry.target.id);
					}
				}
			},
			{ rootMargin: "-35% 0px -55% 0px" }
		);
		for (const section of sections) {
			observer.observe(section);
		}
		const onScroll = () => {
			const max = document.documentElement.scrollHeight - window.innerHeight;
			setProgress(max > 0 ? window.scrollY / max : 0);
		};
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			observer.disconnect();
			window.removeEventListener("scroll", onScroll);
		};
	}, [parts]);

	// Keep the lit part in view on a narrow screen, where the bar scrolls.
	useEffect(() => {
		if (!active) {
			return;
		}
		// Scroll the bar sideways only, never the page.
		const link = document.querySelector<HTMLElement>(
			`.s0-nav a[href="#${active}"]`
		);
		const list = link?.closest("ol");
		if (link && list) {
			list.scrollTo({
				behavior: "smooth",
				left: link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2,
			});
		}
	}, [active]);

	return (
		<nav aria-label="Parts of the update" className="s0-nav">
			<ol>
				{parts.map((part) => (
					<li key={part.id}>
						<a
							aria-current={active === part.id ? "true" : undefined}
							href={`#${part.id}`}
						>
							<span>{part.number}</span>
							{part.label}
						</a>
					</li>
				))}
			</ol>
			<i
				aria-hidden="true"
				className="s0-nav__progress"
				style={{ transform: `scaleX(${progress})` }}
			/>
		</nav>
	);
}
