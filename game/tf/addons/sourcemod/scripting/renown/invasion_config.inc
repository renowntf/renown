#if defined _RENOWN_INVASION_CONFIG_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_CONFIG_INCLUDED

// Invasion: how Renown configures the upstream plugins it runs on. Be With
// Robots: Expanded & Enhanced (sm_bwree_*) and Defender Bots
// (sm_redbots_manager_*) stay unmodified; these are their own settings,
// set while Invasion is on and put back when it stops.

#define RENOWN_INVASION_SETTING_COUNT 15

char g_RenownInvasionSettings[RENOWN_INVASION_SETTING_COUNT][2][48] =
{
    // Every human on BLU is a robot, however many join.
    { "sm_bwree_max_invaders", "32" },
    // No wait before a human may be a robot again: Invasion has no RED humans.
    { "sm_bwree_invader_cooldown_mode", "0" },
    // Credits are Renown's ledger (invasion_credits.inc), never a robot's drop.
    { "sm_bwree_drop_credits", "0" },
    // MvM's bomb upgrade stages for a human carrier (defensive buff, regen, crits).
    { "sm_bwree_bomb_upgrade_mode", "2" },
    // A player keeps the class they picked (invasion_teams.inc); a giant of
    // that class still happens, as in a popfile.
    { "sm_bwree_robot_own_loadout_chance", "100" },
    { "sm_bwree_robot_giant_chance", "10" },
    { "sm_bwree_min_players_for_giants", "0" },
    // Robots never buy back and never drop their weapons: stock MvM rules.
    { "sm_bwree_allow_buyback", "0" },
    { "sm_bwree_allow_drop_item", "0" },
    // RED is Defender Bots only, added by Renown (invasion_teams.inc).
    { "sm_redbots_manager_mode", "0" },
    { "sm_redbots_manager_kick_bots", "0" },
    { "sm_redbots_manager_defender_team_size", "6" },
    { "sm_redbots_manager_min_players", "-1" },
    { "sm_redbots_manager_bot_request_credits", "0" },
    // The stock 6 defenders: TF2 keeps RED at this size.
    { "tf_mvm_defenders_team_size", "6" },
};

// The values the server had before Invasion set them, by convar name.
StringMap g_RenownInvasionSaved;

// Sets every upstream setting and remembers the server's own value. A
// setting whose plugin is not loaded is skipped; Invasion says so once.
void ApplyRenownInvasionSettings()
{
    if (g_RenownInvasionSaved == null)
    {
        g_RenownInvasionSaved = new StringMap();
    }
    int missing = 0;
    for (int index = 0; index < RENOWN_INVASION_SETTING_COUNT; index++)
    {
        ConVar convar = FindConVar(g_RenownInvasionSettings[index][0]);
        if (convar == null)
        {
            missing++;
            continue;
        }
        char current[48];
        convar.GetString(current, sizeof(current));
        if (!g_RenownInvasionSaved.ContainsKey(g_RenownInvasionSettings[index][0]))
        {
            g_RenownInvasionSaved.SetString(g_RenownInvasionSettings[index][0], current);
        }
        convar.SetString(g_RenownInvasionSettings[index][1]);
    }
    if (missing > 0)
    {
        LogError("Renown Invasion needs Be With Robots: Expanded & Enhanced and Defender Bots; %d of their settings were not found", missing);
    }
}

// Puts back what the server had before Invasion.
void RestoreRenownInvasionSettings()
{
    if (g_RenownInvasionSaved == null)
    {
        return;
    }
    for (int index = 0; index < RENOWN_INVASION_SETTING_COUNT; index++)
    {
        char saved[48];
        ConVar convar = FindConVar(g_RenownInvasionSettings[index][0]);
        if (convar != null && g_RenownInvasionSaved.GetString(g_RenownInvasionSettings[index][0], saved, sizeof(saved)))
        {
            convar.SetString(saved);
        }
    }
    g_RenownInvasionSaved.Clear();
}

// Invasion runs only with both upstream plugins loaded.
bool AreRenownInvasionDependenciesLoaded()
{
    return FindConVar("sm_bwree_max_invaders") != null && FindConVar("sm_redbots_manager_mode") != null;
}
