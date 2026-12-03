"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { ContractRotation } from "../contract-rotation";
import { playSound } from "../sound";

/** Orders that were open and are done now, since the last answer. Fresh
 * stamps slam down once, with the medal sound. */
export function useContractsDone(
	rotation: ContractRotation | null,
	authenticated: boolean
): ReadonlySet<string> {
	const known = useRef<Map<string, boolean> | null>(null);
	const bonusKnown = useRef<boolean | null>(null);
	const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
	useEffect(() => {
		if (!(rotation && authenticated)) {
			known.current = null;
			bonusKnown.current = null;
			return;
		}
		const all = [...rotation.daily.contracts, ...rotation.weekly.contracts];
		const before = known.current;
		const newly = before
			? all.filter(
					(contract) => contract.done && before.get(contract.id) === false
				)
			: [];
		const star =
			bonusKnown.current === false && rotation.weekly.bonus.completed;
		known.current = new Map(
			all.map((contract) => [contract.id, contract.done])
		);
		bonusKnown.current = rotation.weekly.bonus.completed;
		if (newly.length === 0 && !star) {
			return;
		}
		playSound("medal");
		for (const contract of newly) {
			toast.success(`${contract.title}: complete`);
		}
		if (star) {
			toast.success("Weekly star earned");
		}
		setFresh(new Set(newly.map((contract) => contract.id)));
	}, [rotation, authenticated]);
	return fresh;
}
