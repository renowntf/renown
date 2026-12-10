// The public and signed-in routes the published document does not describe
// yet, as `METHOD /path`. openapi-routes.test.ts fails when a registered
// route is in none of ./operations, ./excluded.ts and this list, so a new
// route is never left out silently. Describing a route means moving it from
// here to its tag's file in ./operations.

export const UNDESCRIBED_ROUTES: readonly string[] = [];
