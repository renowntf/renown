#if defined _RENOWN_MERC_NAMES_INCLUDED
    #endinput
#endif
#define _RENOWN_MERC_NAMES_INCLUDED

// The names of the nine classes, three weapon slots and four token
// qualities, in the order the token and class cookies use (the TF2 loadout
// order, not TFClassType's). Keys are lower case: commands, cookie names and
// API fields. Labels are for chat and menus. Included once from renown.sp,
// right after numbers.inc.

char g_RenownClassKeys[9][] = { "scout", "soldier", "pyro", "demoman", "heavy", "engineer", "medic", "sniper", "spy" };
char g_RenownClassNames[9][] = { "Scout", "Soldier", "Pyro", "Demoman", "Heavy", "Engineer", "Medic", "Sniper", "Spy" };
char g_RenownSlotNames[3][] = { "primary", "secondary", "melee" };
char g_RenownTokenTierKeys[RENOWN_TOKEN_TIER_COUNT][] = { "freelance", "mercenary", "commando", "elite" };
char g_RenownTokenTierNames[RENOWN_TOKEN_TIER_COUNT][] = { "Freelance", "Mercenary", "Commando", "Elite" };
