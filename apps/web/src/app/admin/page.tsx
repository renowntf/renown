"use client";

import { env } from "@renown/env/web";
import { DEFAULT_SEASON } from "@renown/game-data";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";

type AdminConfig = {
	season: typeof DEFAULT_SEASON;
	mapContracts: Record<string, string[]>;
	contracts: unknown[];
};

export default function AdminPage() {
	const [config, setConfig] = useState<AdminConfig>({
		contracts: [],
		mapContracts: {},
		season: DEFAULT_SEASON,
	});
	const [endDate, setEndDate] = useState("");
	const [mapContracts, setMapContracts] = useState("{}");
	const [message, setMessage] = useState("Loading admin configuration…");

	useEffect(() => {
		const controller = new AbortController();
		fetch(new URL("/api/renown/admin/config", env.NEXT_PUBLIC_SERVER_URL), {
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) => {
				if (!response.ok) {
					throw new Error(
						response.status === 403
							? "Admin role required"
							: "Could not load configuration"
					);
				}
				const next = (await response.json()) as AdminConfig;
				setConfig(next);
				setEndDate(next.season.endDate ?? "");
				setMapContracts(JSON.stringify(next.mapContracts, null, 2));
				setMessage("Admin config ready");
			})
			.catch((error: unknown) => {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				setMessage(
					error instanceof Error
						? error.message
						: "Could not load configuration"
				);
			});
		return () => controller.abort();
	}, []);

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		try {
			const parsedMapContracts = JSON.parse(mapContracts) as Record<
				string,
				string[]
			>;
			const response = await fetch(
				new URL("/api/renown/admin/config", env.NEXT_PUBLIC_SERVER_URL),
				{
					body: JSON.stringify({
						contracts: config.contracts,
						mapContracts: parsedMapContracts,
						season: { ...config.season, endDate: endDate || null },
					}),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			if (!response.ok) {
				throw new Error("Save rejected");
			}
			setMessage("Saved. Source servers receive this on their next sync.");
		} catch {
			setMessage(
				"Save failed. Use valid JSON and an admin Better Auth session."
			);
		}
	}

	return (
		<main className="renown-admin">
			<div className="admin-card">
				<div className="eyebrow">RENOWN ADMIN · BETTER AUTH</div>
				<h1>Season control room</h1>
				<p>
					Change the Season 0 end date and map contract assignments. The
					server-side contract definitions are the source of truth; TF2 servers
					pull them on their next signed sync.
				</p>
				<form onSubmit={save}>
					<label htmlFor="end-date">
						Season end date{" "}
						<input
							id="end-date"
							onChange={(event) => setEndDate(event.target.value)}
							type="date"
							value={endDate}
						/>
					</label>
					<label htmlFor="map-contracts">
						Map contract assignments{" "}
						<textarea
							id="map-contracts"
							onChange={(event) => setMapContracts(event.target.value)}
							rows={10}
							value={mapContracts}
						/>
					</label>
					<button type="submit">Save server config</button>
				</form>
				<small>{message}</small>
				<a href="/">Back to portal</a>
			</div>
		</main>
	);
}
