"use client";

import { useEffect } from "react";

import { startScrollFades } from "@/lib/scroll-fade-watch";

/** The soft edge on every scroll area of the page (styles/base/scroll-fade.css). */
export function ScrollFades() {
	useEffect(() => startScrollFades(), []);
	return null;
}
