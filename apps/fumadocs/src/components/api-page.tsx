"use client";

import { createOpenAPIPage } from "fumadocs-openapi/ui";

/*
 * The API reference page body: the route, its parameters and answers, and
 * code samples. Only API pages render it. No "Send" playground: the API's
 * CORS allows renown.tf only, so a request sent from the docs site would
 * always be refused.
 */
export const APIPage = createOpenAPIPage({ playground: { enabled: false } });
