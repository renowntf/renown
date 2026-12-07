"use client";

import dynamic from "next/dynamic";

import { AdminGate } from "@/components/admin/admin-gate";

// The room's code is its own chunk, fetched only once the gate is open, so
// neither this page's HTML nor its bundle carries any of it.
const AdminControlRoom = dynamic(
	() =>
		import("@/components/admin/admin-control-room").then(
			(module) => module.AdminControlRoom
		),
	{ loading: () => null, ssr: false }
);

export default function AdminPage() {
	return <AdminGate room={AdminControlRoom} />;
}
