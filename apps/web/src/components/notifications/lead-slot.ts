"use client";

// The place the next match's card (portal/post-match-queue.tsx) shares with
// the notices (notification-cards.tsx): one card is on screen at a time, so
// it tells when it has something to say and hears when another goes first.

import { createContext } from "react";

import type { LeadState } from "./notification-view";

export interface LeadSlot {
	tell: (state: LeadState) => void;
	/** Another notice has the place now. */
	waits: boolean;
}

export const LeadSlotContext = createContext<LeadSlot | null>(null);
