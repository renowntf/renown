#if defined _RENOWN_WEAPONS_JOBS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_INCLUDED

// Weapon mastery: the jobs of the items that help instead of kill, as the
// steps in packages/game-data/src/weapon-items.ts ask for them. The items are
// RENOWN_WMI_* (weapons_table.inc). This file has what a merc's conditions
// and kills tell: uses, and kills while an effect is up. Food and fire damage
// are in weapons_jobs_health.inc, game events and user messages in
// weapons_jobs_events.inc.
// Included from weapons.inc.
//
// A count goes to the item in the merc's loadout, not to the active weapon:
// a drink, a jar or a watch is put away before its job is done. "uses" counts
// only while a wave is being played, so nobody fills it in the setup time.

// ---- Effects ----------------------------------------------------------------

// What an item puts on its merc. A kill while it is up is "boosted".
enum RenownWeaponEffect
{
    WeaponEffect_None = 0,
    WeaponEffect_Bonk,
    WeaponEffect_MiniCrits,
    WeaponEffect_Parachute,
    WeaponEffect_RocketJump,
    WeaponEffect_StickyJump,
    WeaponEffect_RocketPack,
    WeaponEffect_Charge,
    WeaponEffect_Cloak,
    WeaponEffect_Count
};

// A charge's blow lands as the charge ends.
#define RENOWN_WM_CHARGE_GRACE 0.5
// "Within 5 seconds of uncloaking."
#define RENOWN_WM_UNCLOAK_SECONDS 5.0
#define RENOWN_WM_WEAPON_NAME_LENGTH 48

bool g_WeaponEffectUp[MAXPLAYERS + 1][WeaponEffect_Count];
// When it ended, 0.0 for never.
float g_WeaponEffectEndedAt[MAXPLAYERS + 1][WeaponEffect_Count];

RenownWeaponEffect GetRenownWeaponItemEffect(int item)
{
    switch (item)
    {
        case RENOWN_WMI_BONK_ATOMIC_PUNCH:
        {
            return WeaponEffect_Bonk;
        }
        case RENOWN_WMI_CRIT_A_COLA, RENOWN_WMI_BUFFALO_STEAK_SANDVICH:
        {
            return WeaponEffect_MiniCrits;
        }
        case RENOWN_WMI_BASE_JUMPER:
        {
            return WeaponEffect_Parachute;
        }
        case RENOWN_WMI_GUNBOATS, RENOWN_WMI_MANTREADS, RENOWN_WMI_ROCKET_JUMPER:
        {
            return WeaponEffect_RocketJump;
        }
        case RENOWN_WMI_STICKY_JUMPER:
        {
            return WeaponEffect_StickyJump;
        }
        case RENOWN_WMI_THERMAL_THRUSTER:
        {
            return WeaponEffect_RocketPack;
        }
        case RENOWN_WMI_ALI_BABAS_WEE_BOOTIES, RENOWN_WMI_CHARGIN_TARGE, RENOWN_WMI_SPLENDID_SCREEN, RENOWN_WMI_TIDE_TURNER:
        {
            return WeaponEffect_Charge;
        }
        case RENOWN_WMI_CLOAK_AND_DAGGER, RENOWN_WMI_INVIS_WATCH:
        {
            return WeaponEffect_Cloak;
        }
    }
    return WeaponEffect_None;
}

// The effect a condition shows. Jumps are not here: their condition does not
// say which weapon made it, their event does.
RenownWeaponEffect GetRenownWeaponConditionEffect(TFCond condition)
{
    switch (condition)
    {
        case TFCond_Bonked:
        {
            return WeaponEffect_Bonk;
        }
        case TFCond_CritCola:
        {
            return WeaponEffect_MiniCrits;
        }
        case TFCond_Parachute:
        {
            return WeaponEffect_Parachute;
        }
        case TFCond_RocketPack:
        {
            return WeaponEffect_RocketPack;
        }
        case TFCond_Charging:
        {
            return WeaponEffect_Charge;
        }
        case TFCond_Cloaked:
        {
            return WeaponEffect_Cloak;
        }
    }
    return WeaponEffect_None;
}

void ResetRenownWeaponJobsClient(int client)
{
    ResetRenownWeaponEffects(client);
    ResetRenownWeaponJobsHealth(client);
    ForgetRenownWeaponAllies(client);
}

void ResetRenownWeaponEffects(int client)
{
    for (int effect = 0; effect < view_as<int>(WeaponEffect_Count); effect++)
    {
        g_WeaponEffectUp[client][effect] = false;
        g_WeaponEffectEndedAt[client][effect] = 0.0;
    }
}

// ---- The loadout ------------------------------------------------------------

// The definition index of an item in the loadout, or -1.
int FindRenownWeaponItem(int client, int item)
{
    if (client < 1 || client > MaxClients || item == RENOWN_WMI_NONE)
    {
        return -1;
    }
    for (int index = 0; index < g_TfLoadoutCount[client]; index++)
    {
        if (GetRenownWeaponItem(g_TfLoadoutDefindex[client][index]) == item)
        {
            return g_TfLoadoutDefindex[client][index];
        }
    }
    return -1;
}

// Counts for an item when the merc has it. False when nothing was counted.
bool CountRenownWeaponItem(int client, int item, int counter, int amount)
{
    if (amount <= 0 || !IsRenownWeaponMasteryActive())
    {
        return false;
    }
    int defindex = FindRenownWeaponItem(client, item);
    int record = defindex == -1 ? -1 : GetRenownWeaponRecord(client);
    if (record == -1)
    {
        return false;
    }
    AddRenownWeaponCount(record, defindex, counter, amount);
    return true;
}

// One use for every item in the loadout with the effect. Eating counts when
// the meal is over, so the steak has its own count below.
void CountRenownWeaponEffectUse(int client, RenownWeaponEffect effect)
{
    if (!g_LiveWaveRunning || !IsRenownWeaponMasteryActive())
    {
        return;
    }
    int record = GetRenownWeaponRecord(client);
    if (record == -1)
    {
        return;
    }
    int loadout[RENOWN_TF_LOADOUT_MAX];
    int count = GetRenownWeaponLoadout(client, loadout, sizeof(loadout));
    for (int index = 0; index < count; index++)
    {
        int item = GetRenownWeaponItem(loadout[index]);
        if (item != RENOWN_WMI_BUFFALO_STEAK_SANDVICH && GetRenownWeaponItemEffect(item) == effect)
        {
            AddRenownWeaponCount(record, loadout[index], RENOWN_WM_USES, 1);
        }
    }
}

// Whose healing a heal is: the Cozy Camper's when the merc heals himself, a
// Heavy's thrown food, a Scout's Mad Milk (an ally hit a milked robot), else
// a Medic's active weapon (a Medi Gun, the Crusader's Crossbow, the
// Amputator). Any other heal of an ally, such as a dispenser's, is no
// weapon's, whatever the merc holds (#194).
int GetRenownWeaponHealingDefindex(int healer, int patient)
{
    if (healer == patient)
    {
        return FindRenownWeaponItem(healer, RENOWN_WMI_COZY_CAMPER);
    }
    if (healer < 1 || healer > MaxClients || !IsClientInGame(healer))
    {
        return -1;
    }
    TFClassType class = TF2_GetPlayerClass(healer);
    if (class == TFClass_Heavy)
    {
        return FindRenownWeaponFood(healer);
    }
    if (class == TFClass_Scout)
    {
        return FindRenownWeaponItem(healer, RENOWN_WMI_MAD_MILK);
    }
    if (class != TFClass_Medic)
    {
        return -1;
    }
    return GetRenownWeaponEntityDefindex(GetEntPropEnt(healer, Prop_Send, "m_hActiveWeapon"));
}

// ---- Conditions -------------------------------------------------------------

// TF2's condition forwards: the weapon jobs are the only ones that listen.
public void TF2_OnConditionAdded(int client, TFCond condition)
{
    OnRenownWeaponConditionAdded(client, condition);
}

public void TF2_OnConditionRemoved(int client, TFCond condition)
{
    OnRenownWeaponConditionRemoved(client, condition);
}

// From TF2_OnConditionAdded above. Robots get conditions all the time, so
// this only looks at the few that matter.
void OnRenownWeaponConditionAdded(int client, TFCond condition)
{
    if (condition == TFCond_Sapped)
    {
        CountRenownWeaponSap(client);
        return;
    }
    if (condition == TFCond_Taunting)
    {
        StartRenownWeaponMeal(client);
        return;
    }
    RenownWeaponEffect effect = GetRenownWeaponConditionEffect(condition);
    if (effect == WeaponEffect_None || !IsRenownRobotMerc(client))
    {
        return;
    }
    g_WeaponEffectUp[client][effect] = true;
    // The rocket pack counts its launches from its own event: one flight can
    // have more than one.
    if (effect != WeaponEffect_RocketPack)
    {
        CountRenownWeaponEffectUse(client, effect);
    }
}

void OnRenownWeaponConditionRemoved(int client, TFCond condition)
{
    if (condition == TFCond_Taunting)
    {
        EndRenownWeaponMeal(client);
        return;
    }
    if (condition == TFCond_BlastJumping)
    {
        EndRenownWeaponEffect(client, WeaponEffect_RocketJump);
        EndRenownWeaponEffect(client, WeaponEffect_StickyJump);
        return;
    }
    RenownWeaponEffect effect = GetRenownWeaponConditionEffect(condition);
    if (effect != WeaponEffect_None)
    {
        EndRenownWeaponEffect(client, effect);
    }
}

void EndRenownWeaponEffect(int client, RenownWeaponEffect effect)
{
    if (g_WeaponEffectUp[client][effect])
    {
        g_WeaponEffectUp[client][effect] = false;
        g_WeaponEffectEndedAt[client][effect] = GetGameTime();
    }
}

bool HasRenownWeaponEffectEndedWithin(int client, RenownWeaponEffect effect, float seconds)
{
    float endedAt = g_WeaponEffectEndedAt[client][effect];
    return endedAt > 0.0 && GetGameTime() - endedAt <= seconds;
}

// TF2 sends a jump's event on every blast, also in the air, and gives the
// condition right after it: a blast while the merc still flies is the same
// jump.
void OnRenownWeaponBlastJump(int client, RenownWeaponEffect effect)
{
    if (client < 1 || client > MaxClients || !IsRenownRobotMerc(client))
    {
        return;
    }
    if (g_WeaponEffectUp[client][effect] && TF2_IsPlayerInCondition(client, TFCond_BlastJumping))
    {
        return;
    }
    g_WeaponEffectUp[client][effect] = true;
    CountRenownWeaponEffectUse(client, effect);
}

// ---- Kills ------------------------------------------------------------------

// Whether a kill came from the effect. The blow of a charge is the shield's
// own, or the melee weapon's while he charges.
bool IsRenownWeaponKillBoosted(int client, RenownWeaponEffect effect, int critType, int customKill, int weaponDefindex, int meleeDefindex)
{
    bool up = g_WeaponEffectUp[client][effect];
    switch (effect)
    {
        case WeaponEffect_MiniCrits:
        {
            return up && critType >= 1;
        }
        case WeaponEffect_Parachute, WeaponEffect_RocketPack:
        {
            return up;
        }
        case WeaponEffect_RocketJump, WeaponEffect_StickyJump:
        {
            // A stomp is the landing itself.
            return up && (customKill == TF_CUSTOM_BOOTS_STOMP || TF2_IsPlayerInCondition(client, TFCond_BlastJumping));
        }
        case WeaponEffect_Charge:
        {
            if (!up && !HasRenownWeaponEffectEndedWithin(client, effect, RENOWN_WM_CHARGE_GRACE))
            {
                return false;
            }
            return customKill == TF_CUSTOM_CHARGE_IMPACT || (meleeDefindex != -1 && weaponDefindex == meleeDefindex);
        }
        case WeaponEffect_Cloak:
        {
            return !up && HasRenownWeaponEffectEndedWithin(client, effect, RENOWN_WM_UNCLOAK_SECONDS);
        }
    }
    return false;
}

// The weapon names player_death gives a kill by a sentry gun the merc steers:
// the Wrangler's and the Giger Counter's.
bool IsRenownWeaponWrangledKill(const char[] weapon)
{
    return StrEqual(weapon, "wrangler_kill") || StrEqual(weapon, "giger_counter");
}

bool IsRenownWeaponSentryKill(const char[] weapon, int customKill)
{
    return StrContains(weapon, "obj_sentrygun") == 0 || StrEqual(weapon, "obj_minisentry") || IsRenownWeaponWrangledKill(weapon) || customKill == TF_CUSTOM_PLAYER_SENTRY;
}

// Called by OnRenownWeaponRobotDeath for each robot a merc destroyed.
void CountRenownWeaponJobKill(int attacker, int record, Event event, const int[] loadout, int loadoutCount)
{
    char weapon[RENOWN_WM_WEAPON_NAME_LENGTH];
    event.GetString("weapon", weapon, sizeof(weapon));
    int critType = event.GetInt("crit_type");
    int customKill = event.GetInt("customkill");
    int weaponDefindex = GetRenownWeaponDefindexFor(attacker, event.GetInt("weapon_def_index", -1));
    int meleeDefindex = GetRenownWeaponEntityDefindex(GetPlayerWeaponSlot(attacker, 2));
    bool sentry = IsRenownWeaponSentryKill(weapon, customKill);
    int active = GetRenownWeaponItem(GetRenownWeaponEntityDefindex(GetEntPropEnt(attacker, Prop_Send, "m_hActiveWeapon")));
    bool wrangled = sentry && (customKill == TF_CUSTOM_PLAYER_SENTRY || IsRenownWeaponWrangledKill(weapon) || active == RENOWN_WMI_WRANGLER);
    for (int index = 0; index < loadoutCount; index++)
    {
        int item = GetRenownWeaponItem(loadout[index]);
        if (item == RENOWN_WMI_NONE)
        {
            continue;
        }
        if (sentry && DoesRenownWeaponItemOwnSentryKill(item, weapon, wrangled))
        {
            AddRenownWeaponCount(record, loadout[index], RENOWN_WM_SENTRY_KILLS, 1);
        }
        RenownWeaponEffect effect = GetRenownWeaponItemEffect(item);
        if (effect != WeaponEffect_None && IsRenownWeaponKillBoosted(attacker, effect, critType, customKill, weaponDefindex, meleeDefindex))
        {
            AddRenownWeaponCount(record, loadout[index], RENOWN_WM_BOOSTED, 1);
        }
    }
}

// Every wrench and the PDA build the gun. The Gunslinger's is the
// mini-sentry; a full-size one was put up with another wrench.
bool DoesRenownWeaponItemOwnSentryKill(int item, const char[] weapon, bool wrangled)
{
    switch (item)
    {
        case RENOWN_WMI_CONSTRUCTION_PDA, RENOWN_WMI_WRENCH, RENOWN_WMI_SOUTHERN_HOSPITALITY, RENOWN_WMI_EUREKA_EFFECT, RENOWN_WMI_JAG:
        {
            return true;
        }
        case RENOWN_WMI_GUNSLINGER:
        {
            return StrContains(weapon, "obj_sentrygun") != 0;
        }
        case RENOWN_WMI_WRANGLER:
        {
            return wrangled;
        }
    }
    return false;
}
