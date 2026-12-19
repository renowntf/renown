#if defined _RENOWN_WEAPONS_COUNTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_COUNTS_INCLUDED

// Weapon mastery: what counts, from game events.
// Included from weapons.inc.

// ---- What counts ------------------------------------------------------------

// The roster weapons in a merc's loadout (tf_loadout.inc): weapon slots and
// worn weapons such as shields, boots and the Razorback. Each index once.
int GetRenownWeaponLoadout(int client, int[] loadout, int maxlen)
{
    int count = 0;
    if (client < 1 || client > MaxClients)
    {
        return 0;
    }
    for (int index = 0; index < g_TfLoadoutCount[client] && count < maxlen; index++)
    {
        int defindex = g_TfLoadoutDefindex[client][index];
        if (!IsRenownWeaponDefindex(defindex))
        {
            continue;
        }
        bool listed = false;
        for (int other = 0; other < count; other++)
        {
            if (loadout[other] == defindex)
            {
                listed = true;
                break;
            }
        }
        if (!listed)
        {
            loadout[count++] = defindex;
        }
    }
    return count;
}

// One robot the merc killed: the weapon of the killing blow, and every
// weapon in the loadout for "worn".
void CountRenownWeaponKill(int record, int defindex, bool giant, int critType, int customKill, bool buster, const int[] loadout, int loadoutCount)
{
    AddRenownWeaponCount(record, defindex, RENOWN_WM_KILLS, 1);
    if (giant)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_GIANTS, 1);
    }
    if (critType >= 1)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_CRITS, 1);
    }
    if (customKill == RENOWN_WM_CUSTOM_HEADSHOT || customKill == RENOWN_WM_CUSTOM_HEADSHOT_DECAPITATION)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_HEADSHOTS, 1);
    }
    else if (customKill == RENOWN_WM_CUSTOM_BACKSTAB)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_BACKSTABS, 1);
    }
    if (buster)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_BUSTERS, 1);
    }
    for (int index = 0; index < loadoutCount; index++)
    {
        bool listed = false;
        for (int other = 0; other < index; other++)
        {
            if (loadout[other] == loadout[index])
            {
                listed = true;
                break;
            }
        }
        if (listed)
        {
            continue;
        }
        AddRenownWeaponCount(record, loadout[index], RENOWN_WM_WORN, 1);
        if (giant)
        {
            AddRenownWeaponCount(record, loadout[index], RENOWN_WM_WORN_GIANTS, 1);
        }
    }
}

// A mission won: one clear for every weapon in the loadout.
void CountRenownWeaponClear(int record, const int[] loadout, int loadoutCount)
{
    for (int index = 0; index < loadoutCount; index++)
    {
        bool listed = false;
        for (int other = 0; other < index; other++)
        {
            if (loadout[other] == loadout[index])
            {
                listed = true;
                break;
            }
        }
        if (!listed)
        {
            AddRenownWeaponCount(record, loadout[index], RENOWN_WM_CLEARS, 1);
        }
    }
}

int GetRenownWeaponEntityDefindex(int entity)
{
    if (entity <= MaxClients || !IsValidEntity(entity) || !HasEntProp(entity, Prop_Send, "m_iItemDefinitionIndex"))
    {
        return -1;
    }
    return GetEntProp(entity, Prop_Send, "m_iItemDefinitionIndex");
}

// The robot log's own rule (robots.inc): "sentry-buster" is the id of the
// robot's name.
bool IsRenownSentryBusterClient(int client)
{
    int robot = g_RobotOfClient[client];
    if (robot != -1)
    {
        return StrEqual(g_RobotIds[robot], "sentry-buster");
    }
    char name[RENOWN_ROBOT_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    StripRenownNameNumber(name);
    CleanRenownRobotName(name);
    char id[RENOWN_ROBOT_ID_LENGTH];
    BuildRenownRobotId(name, id, sizeof(id));
    return StrEqual(id, "sentry-buster");
}

// Called from HandleRenownRobotEvent for every game event the plugin hooks,
// before the robot log reads it and before it reports.
void HandleRenownWeaponEvent(Event event, const char[] name)
{
    if (!IsRenownWeaponMasteryActive())
    {
        return;
    }
    if (StrEqual(name, "player_death", false))
    {
        OnRenownWeaponRobotDeath(event);
        return;
    }
    if (StrEqual(name, "player_healed", false))
    {
        int healer = GetClientOfUserId(event.GetInt("healer"));
        if (OnRenownWeaponJobHealed(healer, GetClientOfUserId(event.GetInt("patient")), event.GetInt("amount")))
        {
            return;
        }
        int record = GetRenownWeaponRecord(healer);
        if (record != -1)
        {
            AddRenownWeaponCount(record, GetRenownWeaponEntityDefindex(GetEntPropEnt(healer, Prop_Send, "m_hActiveWeapon")), RENOWN_WM_HEALING, event.GetInt("amount"));
        }
        return;
    }
    if (StrEqual(name, "player_hurt", false))
    {
        OnRenownWeaponJobHurt(GetClientOfUserId(event.GetInt("userid")), GetClientOfUserId(event.GetInt("attacker")), event.GetInt("custom"), event.GetInt("damageamount"));
        return;
    }
    if (StrEqual(name, "building_healed", false))
    {
        // Entity indexes, not user IDs.
        OnRenownWeaponJobRepaired(event.GetInt("healer"), event.GetInt("amount"));
        return;
    }
    if (StrEqual(name, "player_builtobject", false))
    {
        // Not a building he carried: contracts_events.inc leaves those out.
        OnRenownWeaponJobBuilt(GetClientOfUserId(event.GetInt("userid")), event.GetInt("object"));
        return;
    }
    if (StrEqual(name, "player_chargedeployed", false))
    {
        CountRenownWeaponCharge(GetClientOfUserId(event.GetInt("userid")));
        return;
    }
    if (StrEqual(name, "mvm_mission_complete", false))
    {
        int loadout[RENOWN_TF_LOADOUT_MAX];
        for (int client = 1; client <= MaxClients; client++)
        {
            // A clear only for a merc with every wave of the run (wave_credit.inc).
            int record = RenownMercCompletedRun(client) ? GetRenownWeaponRecord(client) : -1;
            if (record != -1)
            {
                CountRenownWeaponClear(record, loadout, GetRenownWeaponLoadout(client, loadout, sizeof(loadout)));
            }
        }
    }
}

// The same robots the robot log counts: a robot (not an objective bot) that
// a merc on the defending team killed, without a feigned death.
void OnRenownWeaponRobotDeath(Event event)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    if (victim < 1 || victim > MaxClients || !IsRenownRobotClient(victim) || (event.GetInt("death_flags") & RENOWN_WM_DEATHFLAG_FEIGN) != 0)
    {
        return;
    }
    int attacker = GetClientOfUserId(event.GetInt("attacker"));
    if (attacker == victim)
    {
        return;
    }
    int classIndex = view_as<int>(TF2_GetPlayerClass(victim));
    if (classIndex < 1 || classIndex > 9 || IsObjectiveBot(victim))
    {
        return;
    }
    int record = GetRenownWeaponRecord(attacker);
    if (record == -1)
    {
        return;
    }
    bool giant;
    if (g_RobotOfClient[victim] != -1)
    {
        giant = g_RobotClientGiant[victim];
    }
    else
    {
        giant = HasEntProp(victim, Prop_Send, "m_bIsMiniBoss") && GetEntProp(victim, Prop_Send, "m_bIsMiniBoss") != 0;
    }
    int loadout[RENOWN_TF_LOADOUT_MAX];
    int loadoutCount = GetRenownWeaponLoadout(attacker, loadout, sizeof(loadout));
    int defindex = event.GetInt("weapon_def_index", -1);
    int customKill = event.GetInt("customkill");
    CountRenownWeaponKill(record, defindex, giant, event.GetInt("crit_type"), customKill, IsRenownSentryBusterClient(victim), loadout, loadoutCount);
    bool sentry = IsRenownMvmSentryKill(event);
    CountRenownWeaponJobKill(record, sentry ? 0 : GetRenownWeaponActiveJobs(attacker, defindex, customKill), sentry, sentry && IsRenownSentryWrangled(attacker), loadout, loadoutCount);
}

// An UberCharge or a banner: both are the merc's secondary.
void CountRenownWeaponCharge(int client)
{
    int record = GetRenownWeaponRecord(client);
    if (record != -1)
    {
        AddRenownWeaponCount(record, GetRenownWeaponEntityDefindex(GetPlayerWeaponSlot(client, 1)), RENOWN_WM_CHARGES, 1);
    }
}

public void Event_RenownWeaponBanner(Event event, const char[] name, bool dontBroadcast)
{
    if (IsRenownWeaponMasteryActive())
    {
        int owner = GetClientOfUserId(event.GetInt("buff_owner"));
        StartRenownWeaponBanner(owner);
        CountRenownWeaponCharge(owner);
    }
}

// From HandleRenownRobotEntityCreated.
void HandleRenownWeaponEntityCreated(int entity, const char[] classname)
{
    if (StrEqual(classname, "tank_boss"))
    {
        SDKHook(entity, SDKHook_OnTakeDamagePost, OnRenownWeaponTankDamaged);
    }
}

public void OnRenownWeaponTankDamaged(int victim, int attacker, int inflictor, float damage, int damagetype, int weapon, const float damageForce[3], const float damagePosition[3])
{
    if (damage <= 0.0 || attacker < 1 || attacker > MaxClients || !IsRenownWeaponMasteryActive())
    {
        return;
    }
    int record = GetRenownWeaponRecord(attacker);
    if (record != -1)
    {
        AddRenownWeaponCount(record, GetRenownWeaponEntityDefindex(weapon), RENOWN_WM_TANK_DAMAGE, RoundToNearest(damage));
    }
}
