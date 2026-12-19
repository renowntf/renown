"use client";

// The Refresh button of a page's heading (AdminPageFrame) counts up, and the
// reads of the page's panels run again with each count.

import { createContext, useContext } from "react";

export const RefreshContext = createContext(0);

export function useRefreshTurn(): number {
	return useContext(RefreshContext);
}
