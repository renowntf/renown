#if defined _RENOWN_EXPEDITION_BOOSTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXPEDITION_BOOSTS_INCLUDED

// Expedition: boosts for every merc (#187), while the mode is an Expedition
// and not a Gauntlet, which has its own perks and its own board.
//
//   ammo and metal   never run dry (renown_expedition_unlimited_ammo)
//   health regen     a steady trickle, also under fire, on top of the faster
//                    regen out of combat; Bloodlust turns both off
//   fire, reload     faster, on every weapon the merc carries
//   max health       a share of the class's own health, added flat
//
// Each one is about one step of the Upgrade Station: a merc feels it from the
// first second, but the robots still win a fight that nobody plays or upgrades
// for. The fire rate, reload and health boosts are TF2 attributes on the merc.
// Nothing else in Renown and no upgrade uses these three, so a bought upgrade,
// Fast Hands and the boosts multiply (health adds up), and each side takes off
// only its own.
//
// Bots never get a boost. They go on after each spawn and each inventory
// refresh, the rules tick (modes_expedition.inc) keeps them on, and they come
// off at a mode change (exp.inc), at map end and at plugin unload
// (playlist.inc). Included from exp.inc.

// The real ammo limits, upgrades included. Optional: g_RenownStockAmmo is the
// fallback.
#tryinclude <tf2utils>

// TF2 gives the loadout its own attributes first.
#define RENOWN_BOOST_DELAY 0.1
#define RENOWN_BOOST_EPSILON 0.001

// TF2's ammo types a merc never runs out of. The types after metal are the
// Sandman's ball, Jarate, Mad Milk, the Cleaver and the lunchbox: they
// recharge as in stock TF2. Clips are not touched either.
#define RENOWN_AMMO_PRIMARY 1
#define RENOWN_AMMO_SECONDARY 2
#define RENOWN_AMMO_METAL 3
#define RENOWN_ENGINEER_METAL 200

enum
{
    Boost_Fire,
    Boost_Reload,
    Boost_Health,
    Boost_Count
};

// "fire rate penalty", "Reload time decreased" and "SET BONUS: max health
// additive bonus" in TF2's items_game. The first two multiply the time, so a
// value under 1 is faster.
int g_RenownBoostAttributes[Boost_Count] = { 5, 97, 517 };

// Stock reserve ammo by TFClassType: primary and secondary.
int g_RenownStockAmmo[10][2] = { { 0, 0 }, { 32, 36 }, { 25, 75 }, { 20, 32 }, { 16, 24 }, { 150, 150 }, { 200, 32 }, { 200, 32 }, { 20, 24 }, { 32, 200 } };

ConVar g_CvarExpBoosts;
ConVar g_CvarExpBoostRegen;
ConVar g_CvarExpBoostFire;
ConVar g_CvarExpBoostReload;
ConVar g_CvarExpBoostHealth;

// The merc has boosts on, and what the plugin set on them (0 = nothing).
bool g_RenownBoosted[MAXPLAYERS + 1];
float g_RenownBoostSet[MAXPLAYERS + 1][Boost_Count];
// Regen under one whole health point, kept for the next tick.
float g_RenownBoostRegenBank[MAXPLAYERS + 1];
// The last line logged for this merc, so a respawn does not log it again.
char g_RenownBoostLine[MAXPLAYERS + 1][160];

void CreateRenownExpeditionBoostConVars()
{
    g_CvarExpBoosts = CreateConVar("renown_expedition_boosts", "1", "Boosts for every Expedition merc: ammo and metal, health regen, fire rate, reload, max health; 0 off", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarExpBoostRegen = CreateConVar("renown_expedition_boost_regen", "5.0", "Health a second each Expedition merc always regenerates, also under fire; 0 off", FCVAR_NOTIFY, true, 0.0, true, 100.0);
    g_CvarExpBoostFire = CreateConVar("renown_expedition_boost_fire", "1.2", "Fire rate of Expedition mercs, times stock; 1 off", FCVAR_NOTIFY, true, 1.0, true, 3.0);
    g_CvarExpBoostReload = CreateConVar("renown_expedition_boost_reload", "1.25", "Reload speed of Expedition mercs, times stock; 1 off", FCVAR_NOTIFY, true, 1.0, true, 3.0);
    g_CvarExpBoostHealth = CreateConVar("renown_expedition_boost_health", "1.25", "Max health of Expedition mercs, times their class's own; 1 off", FCVAR_NOTIFY, true, 1.0, true, 5.0);
    HookEventEx("post_inventory_application", Event_RenownBoostInventory, EventHookMode_Post);
}

// ---- The rules, without a player ---------------------------------------------------

bool RenownBoostsWanted(bool expedition, bool gauntlet, bool on)
{
    return expedition && !gauntlet && on;
}

// A Gauntlet keeps the endless ammo it always had; only its own switch turns
// that off.
bool RenownBoostAmmoWanted(bool unlimited, bool gauntlet, bool on)
{
    return unlimited && (gauntlet || on);
}

// 1.25 times as fast is 0.8 of the time. 0: no attribute needed.
float RenownBoostTimeValue(float speed)
{
    return speed > 1.0 + RENOWN_BOOST_EPSILON ? 1.0 / speed : 0.0;
}

// The flat health a class gets: a share of its own stock health, so bought
// health stays on top of it.
int RenownBoostExtraHealth(int classHealth, float scale)
{
    return scale > 1.0 ? RoundToNearest(float(classHealth) * (scale - 1.0)) : 0;
}

// Whole health points for this tick; the rest waits in the bank.
int RenownBoostRegenStep(float &bank, float rate, float seconds)
{
    bank += rate * seconds;
    int whole = RoundToFloor(bank);
    bank -= float(whole);
    return whole;
}

// The fallback when TF2 Utils is not running.
int GetRenownStockAmmo(int classIndex, int ammo)
{
    if (classIndex < 1 || classIndex >= sizeof(g_RenownStockAmmo))
    {
        return 0;
    }
    if (ammo == RENOWN_AMMO_METAL)
    {
        return classIndex == view_as<int>(TFClass_Engineer) ? RENOWN_ENGINEER_METAL : 0;
    }
    return ammo == RENOWN_AMMO_PRIMARY || ammo == RENOWN_AMMO_SECONDARY ? g_RenownStockAmmo[classIndex][ammo - 1] : 0;
}

// ---- The boosts on a merc ----------------------------------------------------------

bool IsRenownBoostRun()
{
    return RenownBoostsWanted(g_Mode == Mode_Expedition, IsRenownGauntletRun(), g_CvarExpBoosts.BoolValue);
}

bool IsRenownBoostAmmoOn()
{
    return RenownBoostAmmoWanted(GetConVarBool(g_CvarExpeditionUnlimitedAmmo), IsRenownGauntletRun(), g_CvarExpBoosts.BoolValue);
}

// Human mercs only, on the mercs' own team.
bool IsRenownBoostMerc(int client)
{
    return IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam();
}

float GetRenownBoostRegen()
{
    // Bloodlust: no passive regen at all, health comes from robot kills.
    return RenownModifierActive(Modifier_Bloodlust) ? 0.0 : g_CvarExpBoostRegen.FloatValue;
}

public void Event_RenownBoostInventory(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client >= 1 && IsRenownBoostMerc(client) && IsRenownBoostRun())
    {
        CreateTimer(RENOWN_BOOST_DELAY, Timer_RenownBoostInventory, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownBoostInventory(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client >= 1 && IsRenownBoostMerc(client) && IsPlayerAlive(client) && IsRenownBoostRun())
    {
        ApplyRenownBoosts(client);
    }
    return Plugin_Stop;
}

// From the rules tick, in every mode. It puts back what a refund of all
// upgrades wiped, follows a changed setting, and takes everything off once
// the run is no plain Expedition any more.
void TickRenownExpeditionBoosts()
{
    if (!IsRenownBoostRun())
    {
        ClearRenownExpeditionBoosts();
        return;
    }
    float regen = GetRenownBoostRegen();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownBoostMerc(client))
        {
            ClearRenownBoostClient(client);
            continue;
        }
        if (!IsPlayerAlive(client) || TF2_GetPlayerClass(client) == TFClass_Unknown)
        {
            g_RenownBoostRegenBank[client] = 0.0;
            continue;
        }
        ApplyRenownBoosts(client);
        if (regen > 0.0)
        {
            HealRenownMerc(client, RenownBoostRegenStep(g_RenownBoostRegenBank[client], regen, RENOWN_HEALTH_TICK));
        }
    }
}

void ApplyRenownBoosts(int client)
{
    g_RenownBoosted[client] = true;
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        ApplyRenownBoostAttributes(client);
    }
#endif
    char line[sizeof(g_RenownBoostLine[])];
    FormatRenownBoosts(client, line, sizeof(line));
    if (!StrEqual(line, g_RenownBoostLine[client]))
    {
        strcopy(g_RenownBoostLine[client], sizeof(g_RenownBoostLine[]), line);
        LogMessage("Renown Expedition boosts on client %d: %s", client, line);
    }
}

#if defined _tf2attributes_included
void ApplyRenownBoostAttributes(int client)
{
    float wanted[Boost_Count];
    wanted[Boost_Fire] = RenownBoostTimeValue(g_CvarExpBoostFire.FloatValue);
    wanted[Boost_Reload] = RenownBoostTimeValue(g_CvarExpBoostReload.FloatValue);
    int classHealth = GetRenownClassBaseHealth(view_as<int>(TF2_GetPlayerClass(client)));
    wanted[Boost_Health] = float(RenownBoostExtraHealth(classHealth, g_CvarExpBoostHealth.FloatValue));

    bool changed = false;
    int moreHealth = 0;
    for (int boost = 0; boost < Boost_Count; boost++)
    {
        Address current = TF2Attrib_GetByDefIndex(client, g_RenownBoostAttributes[boost]);
        float has = current != Address_Null ? TF2Attrib_GetValue(current) : 0.0;
        if (FloatAbs(has - wanted[boost]) < RENOWN_BOOST_EPSILON)
        {
            g_RenownBoostSet[client][boost] = wanted[boost];
            continue;
        }
        if (wanted[boost] <= 0.0)
        {
            // Turned off while it was on: only the plugin's own goes.
            if (g_RenownBoostSet[client][boost] > 0.0)
            {
                TF2Attrib_RemoveByDefIndex(client, g_RenownBoostAttributes[boost]);
                g_RenownBoostSet[client][boost] = 0.0;
                changed = true;
            }
            continue;
        }
        if (!TF2Attrib_SetByDefIndex(client, g_RenownBoostAttributes[boost], wanted[boost]))
        {
            g_RenownBoostSet[client][boost] = has;
            continue;
        }
        g_RenownBoostSet[client][boost] = wanted[boost];
        changed = true;
        if (boost == Boost_Health)
        {
            moreHealth = RoundToNearest(wanted[boost] - has);
        }
    }
    if (!changed)
    {
        return;
    }
    // Read before TF2 works the new maximum out.
    int maxHealth = GetRenownClientMaxHealth(client);
    TF2Attrib_ClearCache(client);
    int health = GetClientHealth(client);
    if (moreHealth > 0 && maxHealth > 0 && health < maxHealth + moreHealth)
    {
        // The new room comes filled, as a spawn does.
        SetEntityHealth(client, health + moreHealth < maxHealth + moreHealth ? health + moreHealth : maxHealth + moreHealth);
    }
}
#endif

// What is really on the merc, for the log: "Soldier, endless ammo and metal,
// +5.0 health a second, fire x1.20, reload x1.25, max health +50".
void FormatRenownBoosts(int client, char[] line, int maxlen)
{
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex < 0 || classIndex >= sizeof(g_RenownMasteryClassNames))
    {
        classIndex = 0;
    }
    strcopy(line, maxlen, g_RenownMasteryClassNames[classIndex]);
    if (IsRenownBoostAmmoOn())
    {
        StrCat(line, maxlen, ", endless ammo and metal");
    }
    char part[48];
    float regen = GetRenownBoostRegen();
    if (regen > 0.0)
    {
        FormatEx(part, sizeof(part), ", +%.1f health a second", regen);
        StrCat(line, maxlen, part);
    }
    if (g_RenownBoostSet[client][Boost_Fire] > 0.0)
    {
        FormatEx(part, sizeof(part), ", fire x%.2f", 1.0 / g_RenownBoostSet[client][Boost_Fire]);
        StrCat(line, maxlen, part);
    }
    if (g_RenownBoostSet[client][Boost_Reload] > 0.0)
    {
        FormatEx(part, sizeof(part), ", reload x%.2f", 1.0 / g_RenownBoostSet[client][Boost_Reload]);
        StrCat(line, maxlen, part);
    }
    if (g_RenownBoostSet[client][Boost_Health] > 0.0)
    {
        FormatEx(part, sizeof(part), ", max health +%d", RoundToNearest(g_RenownBoostSet[client][Boost_Health]));
        StrCat(line, maxlen, part);
    }
}

// Health up to the merc's maximum, upgrades and boosts included. Never takes
// overheal away.
void HealRenownMerc(int client, int amount)
{
    int health = GetClientHealth(client);
    int maxHealth = GetRenownClientMaxHealth(client);
    if (amount <= 0 || maxHealth <= 0 || health >= maxHealth)
    {
        return;
    }
    SetEntityHealth(client, health + amount < maxHealth ? health + amount : maxHealth);
}

// Reserve ammo and metal back to the merc's own maximum, four times a second.
// Set straight on the merc: a real ammo pickup would also charge or heal
// through weapons that live on ammo packs.
void KeepRenownMercAmmo(int client)
{
    for (int ammo = RENOWN_AMMO_PRIMARY; ammo <= RENOWN_AMMO_METAL; ammo++)
    {
        int most = GetRenownMercMaxAmmo(client, ammo);
        if (GetEntProp(client, Prop_Send, "m_iAmmo", 4, ammo) < most)
        {
            SetEntProp(client, Prop_Send, "m_iAmmo", most, 4, ammo);
        }
    }
}

int GetRenownMercMaxAmmo(int client, int ammo)
{
#if defined __nosoop_tf2_utils_included
    if (GetFeatureStatus(FeatureType_Native, "TF2Util_GetPlayerMaxAmmo") == FeatureStatus_Available)
    {
        return TF2Util_GetPlayerMaxAmmo(client, ammo);
    }
#endif
    return GetRenownStockAmmo(view_as<int>(TF2_GetPlayerClass(client)), ammo);
}

// ---- Off again ---------------------------------------------------------------------

// Every merc: a mode change, a Gauntlet, the switch, map end, plugin unload.
void ClearRenownExpeditionBoosts()
{
    int mercs = 0;
    int left = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_RenownBoosted[client])
        {
            continue;
        }
        mercs++;
        left += ClearRenownBoostClient(client);
    }
    if (mercs > 0)
    {
        LogMessage("Renown Expedition boosts off: %d mercs, mode %s, %d boost attributes left", mercs, GetModeName(), left);
    }
}

// Takes off what the plugin put on this merc, and nothing else. Returns how
// many boost attributes are still there: 0, or something went wrong.
int ClearRenownBoostClient(int client)
{
    if (!g_RenownBoosted[client])
    {
        return 0;
    }
    int left = 0;
#if defined _tf2attributes_included
    if (IsClientInGame(client) && LibraryExists("tf2attributes"))
    {
        for (int boost = 0; boost < Boost_Count; boost++)
        {
            if (g_RenownBoostSet[client][boost] <= 0.0)
            {
                continue;
            }
            TF2Attrib_RemoveByDefIndex(client, g_RenownBoostAttributes[boost]);
            left += TF2Attrib_GetByDefIndex(client, g_RenownBoostAttributes[boost]) != Address_Null ? 1 : 0;
        }
        TF2Attrib_ClearCache(client);
    }
#endif
    ForgetRenownBoostClient(client);
    return left;
}

// From OnClientDisconnect (playlist_squad_modifiers.inc): the slot is free.
void ForgetRenownBoostClient(int client)
{
    g_RenownBoosted[client] = false;
    g_RenownBoostRegenBank[client] = 0.0;
    g_RenownBoostLine[client][0] = '\0';
    for (int boost = 0; boost < Boost_Count; boost++)
    {
        g_RenownBoostSet[client][boost] = 0.0;
    }
}
