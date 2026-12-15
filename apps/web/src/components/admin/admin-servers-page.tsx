"use client";

// /admin/servers: how many game servers may run, and the server builds.

import { AdminServerBuilds } from "@/components/admin/admin-server-builds";
import { AdminServerCap } from "@/components/admin/admin-server-cap";

export function AdminServersPage() {
	return (
		<>
			<AdminServerCap />
			<AdminServerBuilds />
		</>
	);
}
