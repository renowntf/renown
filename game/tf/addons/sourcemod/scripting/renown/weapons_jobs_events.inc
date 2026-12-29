#if defined _RENOWN_WEAPONS_JOBS_EVENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_EVENTS_INCLUDED

// Weapon mastery: the jobs TF2 tells in a game event or a user message
// (weapons_jobs.inc has the rest). Included from weapons.inc.

// How far from a sapped robot its sapper can be.
#define RENOWN_WM_SAPPER_RANGE 300.0

// Who an owner's banner has buffed since it was blown.
bool g_WeaponAllyBuffed[MAXPLAYERS + 1][MAXPLAYERS + 1];

// Called from InitRenownWeapons. None of these is a contract event; a
// contract that names one is counted there, never here.
void InitRenownWeaponJobs()
{
    HookEventEx("player_buff", Event_RenownWeaponAlly, EventHookMode_Post);
    HookEventEx("gas_doused_player_ignited", Event_RenownWeaponGas, EventHookMode_Post);
    HookEventEx("deadringer_cheat_death", Event_RenownWeaponCheatDeath, EventHookMode_Post);
    HookEventEx("damage_mitigated", Event_RenownWeaponMitigated, EventHookMode_Post);
    HookEventEx("damage_prevented", Event_RenownWeaponPrevented, EventHookMode_Post);
    HookEventEx("rocket_jump", Event_RenownWeaponJump, EventHookMode_Post);
    HookEventEx("sticky_jump", Event_RenownWeaponJump, EventHookMode_Post);
    HookEventEx("rocketpack_launch", Event_RenownWeaponLaunch, EventHookMode_Post);
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ResetRenownWeaponJobsClient(client);
    }
    if (GetUserMessageType() != UM_BitBuf)
    {
        return;
    }
    UserMsg jarated = GetUserMessageId("PlayerJarated");
    if (jarated != INVALID_MESSAGE_ID)
    {
        HookUserMessage(jarated, OnRenownWeaponJarated);
    }
    UserMsg blocked = GetUserMessageId("PlayerShieldBlocked");
    if (blocked != INVALID_MESSAGE_ID)
    {
        HookUserMessage(blocked, OnRenownWeaponShieldBlocked);
    }
}

// A robot that counts: not one of the bots that protect an objective.
bool IsRenownWeaponRobot(int client)
{
    return IsRenownRobotClient(client) && !IsObjectiveBot(client);
}

// The contract events that are a job, from HandleRenownWeaponEvent. True when
// the event was one.
bool HandleRenownWeaponJobEvent(Event event, const char[] name)
{
    if (StrEqual(name, "player_spawn", false))
    {
        int client = GetClientOfUserId(event.GetInt("userid"));
        if (client >= 1 && client <= MaxClients)
        {
            ResetRenownWeaponEffects(client);
        }
        return true;
    }
    if (StrEqual(name, "player_builtobject", false))
    {
        // A building put down again never gets here (contracts_events.inc).
        if (g_LiveWaveRunning && event.GetInt("object") != view_as<int>(TFObject_Sapper))
        {
            int builder = GetClientOfUserId(event.GetInt("userid"));
            CountRenownWeaponItem(builder, RENOWN_WMI_CONSTRUCTION_PDA, RENOWN_WM_USES, 1);
            CountRenownWeaponItem(builder, RENOWN_WMI_JAG, RENOWN_WM_USES, 1);
        }
        return true;
    }
    if (StrEqual(name, "building_healed", false))
    {
        // "healer" is an entity index here, not a user id.
        CountRenownWeaponRepair(event.GetInt("healer"), event.GetInt("amount"));
        return true;
    }
    return false;
}

// The wrench in his hands does the repair.
void CountRenownWeaponRepair(int client, int amount)
{
    int record = GetRenownWeaponRecord(client);
    if (record == -1)
    {
        return;
    }
    int defindex = GetRenownWeaponEntityDefindex(GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon"));
    int item = GetRenownWeaponItem(defindex);
    if (item == RENOWN_WMI_WRENCH || item == RENOWN_WMI_SOUTHERN_HOSPITALITY || item == RENOWN_WMI_EUREKA_EFFECT)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_REPAIRED, amount);
    }
}

// ---- Banners ----------------------------------------------------------------

void ForgetRenownWeaponAllies(int owner)
{
    if (owner < 0 || owner > MAXPLAYERS)
    {
        return;
    }
    for (int ally = 0; ally <= MAXPLAYERS; ally++)
    {
        g_WeaponAllyBuffed[owner][ally] = false;
    }
}

// TF2 sends this for everyone in range, about once a second while the banner
// is up. Each ally counts once per time it was blown.
public void Event_RenownWeaponAlly(Event event, const char[] name, bool dontBroadcast)
{
    int ally = GetClientOfUserId(event.GetInt("userid"));
    int owner = GetClientOfUserId(event.GetInt("buff_owner"));
    if (ally < 1 || owner < 1 || ally == owner || g_WeaponAllyBuffed[owner][ally])
    {
        return;
    }
    g_WeaponAllyBuffed[owner][ally] = true;
    CountRenownClassStatAlly(owner);
    if (!IsRenownWeaponMasteryActive())
    {
        return;
    }
    int record = TF2_GetPlayerClass(owner) == TFClass_Soldier ? GetRenownWeaponRecord(owner) : -1;
    if (record == -1)
    {
        return;
    }
    AddRenownWeaponCount(record, GetRenownWeaponEntityDefindex(GetPlayerWeaponSlot(owner, 1)), RENOWN_WM_ALLIES, 1);
}

// ---- Robots covered ---------------------------------------------------------

// Jarate, Mad Milk and gas all send this; gas counts when it burns.
void CountRenownWeaponJar(int attacker, int victim)
{
    if (!IsRenownWeaponRobot(victim))
    {
        return;
    }
    CountRenownClassStatJar(attacker);
    if (!CountRenownWeaponItem(attacker, RENOWN_WMI_JARATE, RENOWN_WM_COVERED, 1))
    {
        CountRenownWeaponItem(attacker, RENOWN_WMI_MAD_MILK, RENOWN_WM_COVERED, 1);
    }
}

public Action OnRenownWeaponJarated(UserMsg message, BfRead data, const int[] players, int playersNum, bool reliable, bool init)
{
    int attacker = data.ReadByte();
    CountRenownWeaponJar(attacker, data.ReadByte());
    return Plugin_Continue;
}

// The fields are entity indexes.
public void Event_RenownWeaponGas(Event event, const char[] name, bool dontBroadcast)
{
    if (IsRenownWeaponRobot(event.GetInt("victim")))
    {
        CountRenownWeaponItem(event.GetInt("douser"), RENOWN_WMI_GAS_PASSER, RENOWN_WM_COVERED, 1);
    }
}

// From the sapped condition, so each sapped robot counts once per sap, also
// the ones the sapper's blast reached.
void CountRenownWeaponSap(int robot)
{
    if (!IsRenownWeaponRobot(robot))
    {
        return;
    }
    int spy = FindRenownWeaponSapperOwner(robot);
    if (spy == -1)
    {
        return;
    }
    CountRenownClassStatSap(spy);
    if (IsRenownWeaponMasteryActive() && !CountRenownWeaponItem(spy, RENOWN_WMI_SAPPER, RENOWN_WM_COVERED, 1))
    {
        CountRenownWeaponItem(spy, RENOWN_WMI_RED_TAPE_RECORDER, RENOWN_WM_COVERED, 1);
    }
}

bool HasRenownWeaponSapper(int client)
{
    return FindRenownWeaponItem(client, RENOWN_WMI_SAPPER) != -1 || FindRenownWeaponItem(client, RENOWN_WMI_RED_TAPE_RECORDER) != -1;
}

// The Spy who sapped the robot: the one TF2 says slowed it, or for a giant
// that was not slowed the owner of the nearest sapper.
int FindRenownWeaponSapperOwner(int robot)
{
    if (HasEntProp(robot, Prop_Send, "m_hStunner"))
    {
        int stunner = GetEntPropEnt(robot, Prop_Send, "m_hStunner");
        if (stunner >= 1 && stunner <= MaxClients && HasRenownWeaponSapper(stunner))
        {
            return stunner;
        }
    }
    float origin[3], other[3];
    GetClientAbsOrigin(robot, origin);
    int owner = -1;
    float nearest = RENOWN_WM_SAPPER_RANGE;
    int sapper = -1;
    while ((sapper = FindEntityByClassname(sapper, "obj_attachment_sapper")) != -1)
    {
        int builder = GetEntPropEnt(sapper, Prop_Send, "m_hBuilder");
        if (builder < 1 || builder > MaxClients || !HasRenownWeaponSapper(builder))
        {
            continue;
        }
        // It sits on its robot, so its own origin is an offset.
        int parent = GetEntPropEnt(sapper, Prop_Send, "moveparent");
        GetEntPropVector(parent > 0 ? parent : sapper, Prop_Send, "m_vecOrigin", other);
        float distance = GetVectorDistance(origin, other);
        if (distance <= nearest)
        {
            nearest = distance;
            owner = builder;
        }
    }
    return owner;
}

// ---- Saves and damage kept off ----------------------------------------------

public Action OnRenownWeaponShieldBlocked(UserMsg message, BfRead data, const int[] players, int playersNum, bool reliable, bool init)
{
    int attacker = data.ReadByte();
    CountRenownWeaponShieldBlock(attacker, data.ReadByte());
    return Plugin_Continue;
}

void CountRenownWeaponShieldBlock(int attacker, int blocker)
{
    if (IsRenownRobotClient(attacker))
    {
        CountRenownWeaponItem(blocker, RENOWN_WMI_RAZORBACK, RENOWN_WM_SAVES, 1);
    }
}

public void Event_RenownWeaponCheatDeath(Event event, const char[] name, bool dontBroadcast)
{
    CountRenownWeaponItem(GetClientOfUserId(event.GetInt("spy")), RENOWN_WMI_DEAD_RINGER, RENOWN_WM_SAVES, 1);
}

public void Event_RenownWeaponMitigated(Event event, const char[] name, bool dontBroadcast)
{
    if (GetRenownWeaponItem(event.GetInt("itemdefindex")) == RENOWN_WMI_DEAD_RINGER)
    {
        CountRenownWeaponItem(GetClientOfUserId(event.GetInt("mitigator")), RENOWN_WMI_DEAD_RINGER, RENOWN_WM_BLOCKED, event.GetInt("amount"));
    }
}

// Sent when Bonk! wears off, with all the damage it took. The fields are
// entity indexes.
public void Event_RenownWeaponPrevented(Event event, const char[] name, bool dontBroadcast)
{
    if (event.GetInt("condition") == view_as<int>(TFCond_Bonked))
    {
        CountRenownWeaponItem(event.GetInt("victim"), RENOWN_WMI_BONK_ATOMIC_PUNCH, RENOWN_WM_BLOCKED, event.GetInt("amount"));
    }
}

// ---- Jumps and launches -----------------------------------------------------

public void Event_RenownWeaponJump(Event event, const char[] name, bool dontBroadcast)
{
    OnRenownWeaponBlastJump(GetClientOfUserId(event.GetInt("userid")), StrEqual(name, "sticky_jump", false) ? WeaponEffect_StickyJump : WeaponEffect_RocketJump);
}

public void Event_RenownWeaponLaunch(Event event, const char[] name, bool dontBroadcast)
{
    CountRenownWeaponEffectUse(GetClientOfUserId(event.GetInt("userid")), WeaponEffect_RocketPack);
}
