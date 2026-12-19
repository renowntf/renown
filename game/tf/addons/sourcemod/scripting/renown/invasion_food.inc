#if defined _RENOWN_INVASION_FOOD_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_FOOD_INCLUDED

// A robot player eating or drinking: TF2 plays the lunchbox taunt, but the
// robot models have no eat or drink sequence (bot_heavy_animations.mdl and
// bot_scout_animations.mdl carry only taunt01 to taunt05 for taunts), so the
// robot stood still. While the eating taunt lasts, a stand-in
// (invasion_puppet.inc) plays the robot's own first taunt instead.

#define RENOWN_INVASION_EAT_SEQUENCE "taunt01"

bool g_RenownEating[MAXPLAYERS + 1];

bool IsRenownLunchboxActive(int client)
{
    int weapon = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
    if (weapon <= MaxClients)
    {
        return false;
    }
    char classname[48];
    GetEntityClassname(weapon, classname, sizeof(classname));
    return StrContains(classname, "tf_weapon_lunchbox") == 0;
}

void OnRenownInvasionConditionAdded(int client, TFCond condition)
{
    if (condition != TFCond_Taunting || !IsRenownInvasionBluPlayer(client) || IsRenownInvasionDeploying(client) || !IsRenownLunchboxActive(client))
    {
        return;
    }
    if (ShowRenownInvasionPuppet(client, RENOWN_INVASION_EAT_SEQUENCE))
    {
        g_RenownEating[client] = true;
        RenownTrace("invasion_eat", "client=%d", client);
    }
}

void OnRenownInvasionConditionRemoved(int client, TFCond condition)
{
    if (condition == TFCond_Taunting && g_RenownEating[client])
    {
        g_RenownEating[client] = false;
        HideRenownInvasionPuppet(client);
        RenownTrace("invasion_eat_done", "client=%d", client);
    }
}

public void TF2_OnConditionAdded(int client, TFCond condition)
{
    if (g_RenownInvasion)
    {
        OnRenownInvasionConditionAdded(client, condition);
    }
    // Weapon mastery: charges, drinks, meals, cloaks (weapons_jobs_events.inc).
    OnRenownWeaponConditionAdded(client, condition);
}

public void TF2_OnConditionRemoved(int client, TFCond condition)
{
    if (g_RenownInvasion)
    {
        OnRenownInvasionConditionRemoved(client, condition);
    }
    OnRenownWeaponConditionRemoved(client, condition);
}

void ResetRenownEatingClient(int client)
{
    g_RenownEating[client] = false;
}
