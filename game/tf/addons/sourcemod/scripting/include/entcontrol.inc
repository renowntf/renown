/**
 * Narrow optional interface used by Renown's map-location cache.
 *
 * The native contract is from LeGone's EntControl extension. Renown only
 * consumes its navigation cache; it does not load the full EntControl plugin.
 */
#if defined _entcontrol_included
    #endinput
#endif
#define _entcontrol_included

native bool EC_Nav_Load();
native bool EC_Nav_CachePositions();
native bool EC_Nav_GetNextHidingSpot(float randomPosition[3]);

public SharedPlugin __pl_entcontrol =
{
    name = "entcontrol",
    file = "entcontrol.ext",
#if defined REQUIRE_EXTENSIONS
    required = 1,
#else
    required = 0,
#endif
};

#if !defined REQUIRE_EXTENSIONS
public void __ext_entcontrol_SetNTVOptional()
{
    MarkNativeAsOptional("EC_Nav_Load");
    MarkNativeAsOptional("EC_Nav_CachePositions");
    MarkNativeAsOptional("EC_Nav_GetNextHidingSpot");
}
#endif
