"use client";

// The admin layout's client part: the gate around the shell, around the page.

import type { ReactNode } from "react";

import { AdminGate } from "./admin-gate";
import { AdminShell } from "./admin-shell";

export function AdminPortal({ children }: Readonly<{ children: ReactNode }>) {
	return <AdminGate frame={AdminShell}>{children}</AdminGate>;
}
