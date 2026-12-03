import { cn } from "cnfast";

import { buttonVariants } from "../ui/button";

interface RoundButton {
	className?: string;
	color: "ghost" | "primary" | "secondary";
	size?: "icon-sm" | "sm";
}

// The chat panel's buttons are all round Fumadocs buttons; only colour, size and
// a few extra classes change.
export function roundButton({ className, color, size }: RoundButton): string {
	return cn(
		buttonVariants({ className: cn("rounded-full", className), color, size })
	);
}
