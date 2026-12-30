#if defined _RENOWN_GAUNTLET_EFFECTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_EFFECTS_INCLUDED

// Gauntlet: what a perk does to the merc who holds it. Perks last the run,
// stack to their max level, and are put on again at every spawn and class
// change (post_inventory_application).
//
// With tf2attributes, perks that TF2 has an attribute for are attributes on
// the merc. Each one uses a hidden or spare attribute the Upgrade Station
// never sells, so a perk never overwrites a bought upgrade:
//   quick_hands      "reload time increased hidden"      1 - 15% x level
//   rapid_fire       "fire rate bonus HIDDEN"            1 - 10% x level
//   deep_pockets     "clip size penalty HIDDEN",          1 + 25% x level
//                    "hidden primary max ammo bonus",
//                    "hidden secondary max ammo penalty"
//   overheal         "patient overheal penalty"          1 + 40% x level
//   fleet_foot       "major move speed bonus"            1 + 7% x level
//   sandbag_plating, "max health additive bonus" or       +25 x level,
//   glass_cannon     "max health additive penalty"       -30% of the class
// Without tf2attributes max health goes through the GetMaxHealth hook and
// move speed through the merc's PreThinkPost; the four perks that only an
// attribute can do (reload, fire rate, clip, overheal) are never offered.
// Damage, kills, Second Wind and Phoenix are hooks either way
// (gauntlet_combat.inc). Every number is the catalog's (gauntlet_catalog.inc).
// Included from gauntlet.inc.

int g_GauntletPerkLevel[MAXPLAYERS + 1][Perk_Count];
// The speed this merc was last set to by Fleet Foot, without tf2attributes.
float g_GauntletSpeedSet[MAXPLAYERS + 1];
// TF2's class health, by TFClassType.
int g_RenownClassBaseHealth[10] = { 0, 125, 125, 200, 175, 150, 300, 175, 125, 125 };

void InitRenownGauntletEffects()
{
    HookEventEx("post_inventory_application", Event_RenownGauntletInventory, EventHookMode_Post);
}

// From OnClientPutInServer: the hooks that do a perk's work without
// tf2attributes, and Second Wind.
void HookRenownGauntletClient(int client)
{
    SDKHook(client, SDKHook_GetMaxHealth, OnRenownGauntletMaxHealth);
    SDKHook(client, SDKHook_PreThinkPost, OnRenownGauntletPreThinkPost);
    SDKHook(client, SDKHook_OnTakeDamageAlive, OnRenownGauntletTakeDamageAlive);
}

int GetRenownPerkLevel(int client, RenownPerk perk)
{
    if (client < 1 || client > MaxClients)
    {
        return 0;
    }
    return g_GauntletPerkLevel[client][perk];
}

// Whether the perks run as TF2 attributes (tf2attributes is loaded).
bool RenownGauntletUsesAttributes()
{
#if defined _tf2attributes_included
    return LibraryExists("tf2attributes");
#else
    return false;
#endif
}

// A perk only an attribute can do is never offered without tf2attributes.
bool IsRenownPerkUsable(RenownPerk perk)
{
    switch (perk)
    {
        case Perk_QuickHands, Perk_RapidFire, Perk_DeepPockets, Perk_Overheal:
        {
            return RenownGauntletUsesAttributes();
        }
    }
    return true;
}

// The merc takes one more level of the perk. Returns the level they hold.
int GainRenownGauntletPerk(int client, RenownPerk perk)
{
    int level = g_GauntletPerkLevel[client][perk] + 1;
    if (level > g_RenownPerkMaxLevel[perk])
    {
        level = g_RenownPerkMaxLevel[perk];
    }
    g_GauntletPerkLevel[client][perk] = level;
    if (perk == Perk_SparePart)
    {
        AddRenownGauntletSparePart(client);
    }
    ApplyRenownGauntletPerks(client, false);
    return level;
}

// A slot changes hands or the run starts over: no perks.
void ResetRenownGauntletMerc(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    bool held = false;
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        held = held || g_GauntletPerkLevel[client][perk] > 0;
        g_GauntletPerkLevel[client][perk] = 0;
    }
    g_GauntletSpeedSet[client] = 0.0;
    ResetRenownGauntletCombat(client);
    ResetRenownGauntletRewards(client);
    ResetRenownGauntletLate(client);
    if (held && IsClientInGame(client))
    {
        ApplyRenownGauntletPerks(client, false);
    }
}

// TF2's own health of a class, by TFClassType.
int GetRenownClassBaseHealth(int classIndex)
{
    return classIndex >= 1 && classIndex < sizeof(g_RenownClassBaseHealth) ? g_RenownClassBaseHealth[classIndex] : 125;
}

// Max health from Sandbag Plating and Glass Cannon, for the merc's class.
int GetRenownGauntletHealthDelta(int client)
{
    int delta = GetRenownPerkNumber(Perk_SandbagPlating, 0) * g_GauntletPerkLevel[client][Perk_SandbagPlating];
    if (g_GauntletPerkLevel[client][Perk_GlassCannon] > 0)
    {
        int base = GetRenownClassBaseHealth(view_as<int>(TF2_GetPlayerClass(client)));
        delta -= RoundToFloor(float(base) * GetRenownPerkShare(Perk_GlassCannon, 1));
    }
    return delta;
}

// Puts the merc's perks on them as they are now. `spawned` also fills their
// health to the new maximum, as a spawn does (half of it for a Phoenix rise).
void ApplyRenownGauntletPerks(int client, bool spawned)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
#if defined _tf2attributes_included
    if (RenownGauntletUsesAttributes())
    {
        ApplyRenownGauntletAttributes(client);
    }
#endif
    if (spawned && IsPlayerAlive(client))
    {
        // A moment later, once TF2 has read the new maximum.
        CreateTimer(0.2, Timer_RenownGauntletFillHealth, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownGauntletFillHealth(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client >= 1 && IsClientInGame(client) && IsPlayerAlive(client))
    {
        int maxHealth = GetRenownClientMaxHealth(client);
        if (maxHealth > 0)
        {
            SetEntityHealth(client, GetRenownGauntletSpawnHealth(client, maxHealth));
        }
    }
    return Plugin_Stop;
}

#if defined _tf2attributes_included
void SetRenownGauntletAttribute(int client, const char[] name, float value, bool on)
{
    if (on)
    {
        TF2Attrib_SetByName(client, name, value);
    }
    else
    {
        TF2Attrib_RemoveByName(client, name);
    }
}

void ApplyRenownGauntletAttributes(int client)
{
    int reload = g_GauntletPerkLevel[client][Perk_QuickHands];
    SetRenownGauntletAttribute(client, "reload time increased hidden", 1.0 - GetRenownPerkShare(Perk_QuickHands, 0) * float(reload), reload > 0);
    int fireRate = g_GauntletPerkLevel[client][Perk_RapidFire];
    SetRenownGauntletAttribute(client, "fire rate bonus HIDDEN", 1.0 - GetRenownPerkShare(Perk_RapidFire, 0) * float(fireRate), fireRate > 0);
    int ammo = g_GauntletPerkLevel[client][Perk_DeepPockets];
    float ammoScale = RenownGauntletScale(GetRenownPerkShare(Perk_DeepPockets, 0), ammo);
    SetRenownGauntletAttribute(client, "clip size penalty HIDDEN", ammoScale, ammo > 0);
    SetRenownGauntletAttribute(client, "hidden primary max ammo bonus", ammoScale, ammo > 0);
    SetRenownGauntletAttribute(client, "hidden secondary max ammo penalty", ammoScale, ammo > 0);
    int overheal = g_GauntletPerkLevel[client][Perk_Overheal];
    SetRenownGauntletAttribute(client, "patient overheal penalty", RenownGauntletScale(GetRenownPerkShare(Perk_Overheal, 0), overheal), overheal > 0);
    int speed = g_GauntletPerkLevel[client][Perk_FleetFoot];
    SetRenownGauntletAttribute(client, "major move speed bonus", RenownGauntletScale(GetRenownPerkShare(Perk_FleetFoot, 0), speed), speed > 0);
    int health = GetRenownGauntletHealthDelta(client);
    SetRenownGauntletAttribute(client, "max health additive bonus", float(health), health > 0);
    SetRenownGauntletAttribute(client, "max health additive penalty", float(health), health < 0);
    TF2Attrib_ClearCache(client);
}
#endif

// Every spawn, class change and resupply: the perks again, health filled.
public void Event_RenownGauntletInventory(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client < 1 || !IsRenownPlayer(client) || !IsRenownGauntletSquad(client))
    {
        return;
    }
    // After TF2 has given the loadout its own attributes.
    CreateTimer(0.1, Timer_RenownGauntletInventory, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownGauntletInventory(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client >= 1 && IsRenownGauntletSquad(client))
    {
        ApplyRenownGauntletPerks(client, true);
        RenownTrace("gauntlet_perks_applied", "client=%d attributes=%d health_delta=%d", client, RenownGauntletUsesAttributes(), GetRenownGauntletHealthDelta(client));
    }
    return Plugin_Stop;
}

// Without tf2attributes: Sandbag Plating and Glass Cannon move the maximum.
public Action OnRenownGauntletMaxHealth(int client, int &maxHealth)
{
    // TF2 asks often: the cheap test first.
    if (client < 1 || client > MaxClients || (g_GauntletPerkLevel[client][Perk_SandbagPlating] == 0 && g_GauntletPerkLevel[client][Perk_GlassCannon] == 0) || RenownGauntletUsesAttributes())
    {
        return Plugin_Continue;
    }
    int delta = GetRenownGauntletHealthDelta(client);
    if (delta == 0)
    {
        return Plugin_Continue;
    }
    maxHealth += delta;
    if (maxHealth < 1)
    {
        maxHealth = 1;
    }
    return Plugin_Changed;
}

// Without tf2attributes: Fleet Foot raises the speed TF2 sets. TF2 sets it
// again on its own now and then; each new value is raised once.
public void OnRenownGauntletPreThinkPost(int client)
{
    int level = g_GauntletPerkLevel[client][Perk_FleetFoot];
    if (level <= 0 || RenownGauntletUsesAttributes() || !IsPlayerAlive(client))
    {
        g_GauntletSpeedSet[client] = 0.0;
        return;
    }
    float current = GetEntPropFloat(client, Prop_Send, "m_flMaxspeed");
    if (current <= 1.0 || current == g_GauntletSpeedSet[client])
    {
        return;
    }
    float raised = current * RenownGauntletScale(GetRenownPerkShare(Perk_FleetFoot, 0), level);
    SetEntPropFloat(client, Prop_Send, "m_flMaxspeed", raised);
    g_GauntletSpeedSet[client] = raised;
}
