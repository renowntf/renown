"use client";

// The one place the confirm sheet opens from (lib/second-step.ts), whatever
// page asked. The sheet itself loads the first time a call needs it.

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import { onStepChange, openStep } from "@/lib/second-step";

const StepSheet = dynamic(
	() => import("./step-sheet").then((module) => module.StepSheet),
	{ ssr: false }
);

const nothingOpen = () => null;

export function StepHost() {
	const step = useSyncExternalStore(onStepChange, openStep, nothingOpen);
	return step ? (
		<StepSheet
			ask={step.ask}
			key={`${step.ask.code} ${step.ask.action ?? ""}`}
			onSettle={step.settle}
		/>
	) : null;
}
