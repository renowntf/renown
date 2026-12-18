#if defined _RENOWN_WEAPONS_JOBS_HEALTH_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_HEALTH_INCLUDED

// Weapon mastery: the jobs read from a merc's health, a Heavy's food and the
// fire a Sniper's Danger Shield keeps off (weapons_jobs.inc has the rest).
// Included from weapons.inc.

// CTFPlayer's m_iTauntIndex while the active weapon's own taunt plays.
#define RENOWN_WM_TAUNT_OF_WEAPON 0

// The lunchbox a Heavy is eating from (-1 for none), his health before a
// bite, and what the meal healed.
int g_WeaponMealDefindex[MAXPLAYERS + 1];
int g_WeaponMealHealth[MAXPLAYERS + 1];
int g_WeaponMealHealed[MAXPLAYERS + 1];

// His health before a fire hit, -1 when the Danger Shield takes none of it.
int g_WeaponFireHealth[MAXPLAYERS + 1];

void ResetRenownWeaponJobsHealth(int client)
{
    g_WeaponMealDefindex[client] = -1;
    g_WeaponFireHealth[client] = -1;
}

// ---- Food -------------------------------------------------------------------

bool IsRenownWeaponFood(int item)
{
    return item == RENOWN_WMI_SANDVICH || item == RENOWN_WMI_SECOND_BANANA || item == RENOWN_WMI_DALOKOHS_BAR || item == RENOWN_WMI_BUFFALO_STEAK_SANDVICH;
}

int FindRenownWeaponFood(int client)
{
    for (int index = 0; index < g_TfLoadoutCount[client]; index++)
    {
        if (IsRenownWeaponFood(GetRenownWeaponItem(g_TfLoadoutDefindex[client][index])))
        {
            return g_TfLoadoutDefindex[client][index];
        }
    }
    return -1;
}

// Whether the weapon in hand is a lunchbox item: a Sandvich, a Dalokohs Bar
// and the like.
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

// A Heavy eats with the taunt of his lunchbox. TF2 says nothing about the
// Dalokohs Bar's healing, so his health is read around each think while he
// eats, and only then.
void StartRenownWeaponMeal(int client)
{
    if (!IsRenownRobotMerc(client) || TF2_GetPlayerClass(client) != TFClass_Heavy || g_WeaponMealDefindex[client] != -1 || !IsRenownLunchboxActive(client))
    {
        return;
    }
    if (HasEntProp(client, Prop_Send, "m_iTauntIndex") && GetEntProp(client, Prop_Send, "m_iTauntIndex") != RENOWN_WM_TAUNT_OF_WEAPON)
    {
        return;
    }
    int defindex = GetRenownWeaponEntityDefindex(GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon"));
    if (!IsRenownWeaponFood(GetRenownWeaponItem(defindex)))
    {
        return;
    }
    g_WeaponMealDefindex[client] = defindex;
    g_WeaponMealHealed[client] = 0;
    g_WeaponMealHealth[client] = GetClientHealth(client);
    SDKHook(client, SDKHook_PostThink, OnRenownWeaponMealThink);
    SDKHook(client, SDKHook_PostThinkPost, OnRenownWeaponMealThinkPost);
}

public void OnRenownWeaponMealThink(int client)
{
    g_WeaponMealHealth[client] = GetClientHealth(client);
}

public void OnRenownWeaponMealThinkPost(int client)
{
    int healed = GetClientHealth(client) - g_WeaponMealHealth[client];
    if (healed <= 0 || g_WeaponMealDefindex[client] == -1)
    {
        return;
    }
    g_WeaponMealHealed[client] += healed;
    int record = IsRenownWeaponMasteryActive() ? GetRenownWeaponRecord(client) : -1;
    if (record != -1)
    {
        AddRenownWeaponCount(record, g_WeaponMealDefindex[client], RENOWN_WM_HEALING, healed);
    }
}

// The meal counts when it healed him or the food is gone: a Heavy at full
// health keeps his Sandvich.
void EndRenownWeaponMeal(int client)
{
    int defindex = g_WeaponMealDefindex[client];
    if (defindex == -1)
    {
        return;
    }
    g_WeaponMealDefindex[client] = -1;
    SDKUnhook(client, SDKHook_PostThink, OnRenownWeaponMealThink);
    SDKUnhook(client, SDKHook_PostThinkPost, OnRenownWeaponMealThinkPost);
    if (!g_LiveWaveRunning || !IsRenownWeaponMasteryActive() || (g_WeaponMealHealed[client] <= 0 && !IsRenownWeaponFoodGone(client)))
    {
        return;
    }
    int record = GetRenownWeaponRecord(client);
    if (record != -1)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_USES, 1);
    }
}

bool IsRenownWeaponFoodGone(int client)
{
    int lunchbox = GetPlayerWeaponSlot(client, 1);
    if (lunchbox <= MaxClients || !HasEntProp(lunchbox, Prop_Send, "m_iPrimaryAmmoType"))
    {
        return false;
    }
    int ammoType = GetEntProp(lunchbox, Prop_Send, "m_iPrimaryAmmoType");
    return ammoType >= 0 && GetEntProp(client, Prop_Send, "m_iAmmo", _, ammoType) <= 0;
}

// ---- Fire damage ------------------------------------------------------------

// From OnClientPutInServer.
void HookRenownWeaponClient(int client)
{
#if !defined RENOWN_TESTS && !defined RENOWN_ROBOT_TEST
    if (IsFakeClient(client))
    {
        return;
    }
#endif
    SDKHook(client, SDKHook_OnTakeDamageAlive, OnRenownWeaponFireDamage);
    SDKHook(client, SDKHook_OnTakeDamageAlivePost, OnRenownWeaponFireDamagePost);
}

// Darwin's Danger Shield keeps half of all fire damage off its Sniper, so it
// blocked what he lost.
public Action OnRenownWeaponFireDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    bool fire = (damagetype & (DMG_BURN | DMG_PLASMA)) != 0;
    g_WeaponFireHealth[victim] = fire && attacker != victim && FindRenownWeaponItem(victim, RENOWN_WMI_DARWINS_DANGER_SHIELD) != -1 ? GetClientHealth(victim) : -1;
    return Plugin_Continue;
}

public void OnRenownWeaponFireDamagePost(int victim, int attacker, int inflictor, float damage, int damagetype)
{
    int before = g_WeaponFireHealth[victim];
    g_WeaponFireHealth[victim] = -1;
    if (before > 0)
    {
        int after = GetClientHealth(victim);
        CountRenownWeaponItem(victim, RENOWN_WMI_DARWINS_DANGER_SHIELD, RENOWN_WM_BLOCKED, before - (after > 0 ? after : 0));
    }
}
