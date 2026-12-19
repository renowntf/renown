#if defined _RENOWN_WEAPONS_JOBS_EVENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_EVENTS_INCLUDED

// Weapon mastery: when an item does its job. TF2's own events, user messages
// and conditions say so; the counting is in weapons_jobs.inc.
// Included from weapons_jobs.inc.

// TF2's conditions by number (tf_shareddefs.h).
#define RENOWN_WJ_COND_CLOAKED (view_as<TFCond>(4))
#define RENOWN_WJ_COND_TAUNTING (view_as<TFCond>(7))
#define RENOWN_WJ_COND_BONKED (view_as<TFCond>(14))
#define RENOWN_WJ_COND_CHARGING (view_as<TFCond>(17))
#define RENOWN_WJ_COND_MINICRITS (view_as<TFCond>(19))
#define RENOWN_WJ_COND_SAPPED (view_as<TFCond>(50))
#define RENOWN_WJ_COND_PARACHUTE (view_as<TFCond>(80))
#define RENOWN_WJ_COND_BLAST_JUMP (view_as<TFCond>(81))
#define RENOWN_WJ_COND_JET (view_as<TFCond>(125))

#define RENOWN_WJ_CUSTOM_BURNING 3
#define RENOWN_WJ_CUSTOM_BURNING_FLARE 8
#define RENOWN_WJ_CUSTOM_BURNING_ARROW 17
#define RENOWN_WJ_CUSTOM_CHARGE_IMPACT 23
#define RENOWN_WJ_OBJECT_SAPPER 3

// A kill this long after uncloaking, or after a shield charge, is its kill.
#define RENOWN_WJ_UNCLOAK_SECONDS 5.0
#define RENOWN_WJ_CHARGE_SECONDS 0.7
// One blast jump is often two blasts.
#define RENOWN_WJ_JUMP_SECONDS 1.0
#define RENOWN_WJ_SAPPER_RANGE 600.0
// The most one can of Bonk! dodges and one hit on a Dead Ringer keeps off,
// so a Sentry Buster's blast does not fill a step.
#define RENOWN_WJ_BONK_MAX 10000
#define RENOWN_WJ_RINGER_MAX 1000

char g_WeaponJobEvents[][] =
{
    "player_buff",
    "gas_doused_player_ignited",
    "damage_prevented",
    "damage_mitigated",
    "deadringer_cheat_death",
    "rocketpack_launch",
    "rocket_jump",
    "sticky_jump",
};

// How many of the events above and of the two user messages TF2 has.
int g_WeaponJobEventsHooked;
int g_WeaponJobMessagesHooked;
UserMsg g_WeaponJobJarMessage = INVALID_MESSAGE_ID;
UserMsg g_WeaponJobShieldMessage = INVALID_MESSAGE_ID;

// Per banner owner, who this blow already counted.
bool g_WeaponJobBuffed[MAXPLAYERS + 1][MAXPLAYERS + 1];
float g_WeaponJobUncloakedAt[MAXPLAYERS + 1];
float g_WeaponJobChargedAt[MAXPLAYERS + 1];
float g_WeaponJobJumpedAt[MAXPLAYERS + 1];
// The meal being eaten (-1 for none), the health at the first bite and the
// damage taken since.
int g_WeaponJobMeal[MAXPLAYERS + 1];
int g_WeaponJobMealHealth[MAXPLAYERS + 1];
int g_WeaponJobMealHurt[MAXPLAYERS + 1];

void InitRenownWeaponJobs()
{
    g_WeaponJobEventsHooked = 0;
    for (int index = 0; index < sizeof(g_WeaponJobEvents); index++)
    {
        if (HookEventEx(g_WeaponJobEvents[index], Event_RenownWeaponJob, EventHookMode_Post))
        {
            g_WeaponJobEventsHooked++;
        }
    }
    g_WeaponJobMessagesHooked = 0;
    if (GetUserMessageType() == UM_BitBuf)
    {
        g_WeaponJobJarMessage = GetUserMessageId("PlayerJarated");
        g_WeaponJobShieldMessage = GetUserMessageId("PlayerShieldBlocked");
        if (g_WeaponJobJarMessage != INVALID_MESSAGE_ID)
        {
            HookUserMessage(g_WeaponJobJarMessage, OnRenownWeaponJobMessage);
            g_WeaponJobMessagesHooked++;
        }
        if (g_WeaponJobShieldMessage != INVALID_MESSAGE_ID)
        {
            HookUserMessage(g_WeaponJobShieldMessage, OnRenownWeaponJobMessage);
            g_WeaponJobMessagesHooked++;
        }
    }
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ResetRenownWeaponJobClient(client);
    }
}

// From ResetRenownWeaponClient: the slot is someone else now.
void ResetRenownWeaponJobClient(int client)
{
    for (int other = 0; other <= MAXPLAYERS; other++)
    {
        g_WeaponJobBuffed[client][other] = false;
        g_WeaponJobBuffed[other][client] = false;
    }
    g_WeaponJobUncloakedAt[client] = -RENOWN_WJ_UNCLOAK_SECONDS;
    g_WeaponJobChargedAt[client] = -RENOWN_WJ_UNCLOAK_SECONDS;
    g_WeaponJobJumpedAt[client] = -RENOWN_WJ_UNCLOAK_SECONDS;
    g_WeaponJobMeal[client] = -1;
}

// The clock starts again with the map.
bool IsRenownWeaponJobRecent(float at, float seconds)
{
    float since = GetGameTime() - at;
    return since >= 0.0 && since <= seconds;
}

// ---- Banners ----------------------------------------------------------------

// From Event_RenownWeaponBanner: a new blow counts everyone again.
void StartRenownWeaponBanner(int owner)
{
    if (owner < 1 || owner > MaxClients)
    {
        return;
    }
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_WeaponJobBuffed[owner][client] = false;
    }
}

// TF2 says so about once a second for everyone inside the banner's buff.
void OnRenownWeaponBuffed(int client, int owner)
{
    if (client < 1 || client > MaxClients || owner < 1 || owner > MaxClients || client == owner || g_WeaponJobBuffed[owner][client])
    {
        return;
    }
    g_WeaponJobBuffed[owner][client] = true;
    CountRenownWeaponJob(owner, RENOWN_WJ_BANNER, RENOWN_WM_ALLIES, 1);
}

// ---- Events -----------------------------------------------------------------

int ClampRenownWeaponJob(int amount, int most)
{
    return amount > most ? most : amount;
}

public void Event_RenownWeaponJob(Event event, const char[] name, bool dontBroadcast)
{
    if (!IsRenownWeaponMasteryActive())
    {
        return;
    }
    if (StrEqual(name, "player_buff"))
    {
        OnRenownWeaponBuffed(GetClientOfUserId(event.GetInt("userid")), GetClientOfUserId(event.GetInt("buff_owner")));
    }
    else if (StrEqual(name, "rocket_jump"))
    {
        OnRenownWeaponBlastJump(GetClientOfUserId(event.GetInt("userid")), RENOWN_WJ_ROCKET_JUMP);
    }
    else if (StrEqual(name, "sticky_jump"))
    {
        OnRenownWeaponBlastJump(GetClientOfUserId(event.GetInt("userid")), RENOWN_WJ_STICKY_JUMP);
    }
    else if (StrEqual(name, "damage_prevented"))
    {
        if (event.GetInt("condition") == view_as<int>(RENOWN_WJ_COND_BONKED))
        {
            CountRenownWeaponJob(event.GetInt("victim"), RENOWN_WJ_BONK, RENOWN_WM_BLOCKED, ClampRenownWeaponJob(event.GetInt("amount"), RENOWN_WJ_BONK_MAX));
        }
    }
    else if (StrEqual(name, "damage_mitigated"))
    {
        if ((GetRenownWeaponJobs(event.GetInt("itemdefindex")) & RENOWN_WJ_RINGER) != 0)
        {
            CountRenownWeaponJob(GetClientOfUserId(event.GetInt("mitigator")), RENOWN_WJ_RINGER, RENOWN_WM_BLOCKED, ClampRenownWeaponJob(event.GetInt("amount"), RENOWN_WJ_RINGER_MAX));
        }
    }
    else if (StrEqual(name, "deadringer_cheat_death"))
    {
        CountRenownWeaponJob(GetClientOfUserId(event.GetInt("spy")), RENOWN_WJ_RINGER, RENOWN_WM_SAVES, 1);
    }
    else if (StrEqual(name, "gas_doused_player_ignited"))
    {
        if (IsRenownRobotClient(event.GetInt("victim")))
        {
            CountRenownWeaponJob(event.GetInt("douser"), RENOWN_WJ_GAS, RENOWN_WM_COVERED, 1);
        }
    }
    else if (StrEqual(name, "rocketpack_launch"))
    {
        CountRenownWeaponUse(GetClientOfUserId(event.GetInt("userid")), RENOWN_WJ_JET);
    }
}

void OnRenownWeaponBlastJump(int client, int job)
{
    if (client < 1 || client > MaxClients || IsRenownWeaponJobRecent(g_WeaponJobJumpedAt[client], RENOWN_WJ_JUMP_SECONDS))
    {
        return;
    }
    g_WeaponJobJumpedAt[client] = GetGameTime();
    CountRenownWeaponUse(client, job);
}

// PlayerJarated, PlayerShieldBlocked: the attacker, then the victim.
public Action OnRenownWeaponJobMessage(UserMsg message, BfRead data, const int[] players, int playersNum, bool reliable, bool init)
{
    int attacker = data.ReadByte();
    int victim = data.ReadByte();
    if (message == g_WeaponJobShieldMessage)
    {
        CountRenownWeaponJob(victim, RENOWN_WJ_RAZORBACK, RENOWN_WM_SAVES, 1);
    }
    else if (IsRenownRobotClient(victim))
    {
        CountRenownWeaponJob(attacker, RENOWN_WJ_JAR, RENOWN_WM_COVERED, 1);
    }
    return Plugin_Continue;
}

// ---- The events the plugin hooks anyway -------------------------------------

// From HandleRenownWeaponEvent.
void OnRenownWeaponJobHurt(int victim, int attacker, int custom, int damage)
{
    if (damage <= 0 || !IsRenownRobotMerc(victim))
    {
        return;
    }
    if (g_WeaponJobMeal[victim] != -1)
    {
        g_WeaponJobMealHurt[victim] += damage;
    }
    // Darwin's Danger Shield halves fire: what got through is what it kept off.
    if ((custom == RENOWN_WJ_CUSTOM_BURNING || custom == RENOWN_WJ_CUSTOM_BURNING_FLARE || custom == RENOWN_WJ_CUSTOM_BURNING_ARROW) && IsRenownRobotClient(attacker))
    {
        CountRenownWeaponJob(victim, RENOWN_WJ_DARWIN, RENOWN_WM_BLOCKED, damage);
    }
}

// A merc healed themself (the Cozy Camper), or a teammate picked up the
// lunch a Heavy threw. True when the item is counted here.
bool OnRenownWeaponJobHealed(int healer, int patient, int amount)
{
    if (healer == patient)
    {
        CountRenownWeaponJob(healer, RENOWN_WJ_CAMPER, RENOWN_WM_HEALING, amount);
        return true;
    }
    if (healer < 1 || healer > MaxClients || !IsClientInGame(healer) || TF2_GetPlayerClass(healer) != TFClass_Heavy)
    {
        return false;
    }
    CountRenownWeaponJob(healer, RENOWN_WJ_FOOD, RENOWN_WM_HEALING, amount);
    return true;
}

void OnRenownWeaponJobRepaired(int healer, int amount)
{
    int record = GetRenownWeaponRecord(healer);
    if (record == -1)
    {
        return;
    }
    int defindex = GetRenownWeaponEntityDefindex(GetEntPropEnt(healer, Prop_Send, "m_hActiveWeapon"));
    if ((GetRenownWeaponJobs(defindex) & RENOWN_WJ_REPAIR) != 0)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_REPAIRED, amount);
    }
}

void OnRenownWeaponJobBuilt(int client, int object)
{
    if (object != RENOWN_WJ_OBJECT_SAPPER)
    {
        CountRenownWeaponUse(client, RENOWN_WJ_BUILD);
    }
}

// ---- Robots destroyed -------------------------------------------------------

// The jobs whose effect was up when the merc made the kill.
int GetRenownWeaponActiveJobs(int client, int defindex, int customKill)
{
    int active = 0;
    if (TF2_IsPlayerInCondition(client, RENOWN_WJ_COND_MINICRITS))
    {
        active |= RENOWN_WJ_MINICRITS;
    }
    if (TF2_IsPlayerInCondition(client, RENOWN_WJ_COND_BLAST_JUMP))
    {
        active |= RENOWN_WJ_ROCKET_JUMP | RENOWN_WJ_STICKY_JUMP;
    }
    if (TF2_IsPlayerInCondition(client, RENOWN_WJ_COND_PARACHUTE))
    {
        active |= RENOWN_WJ_PARACHUTE;
    }
    if (TF2_IsPlayerInCondition(client, RENOWN_WJ_COND_JET))
    {
        active |= RENOWN_WJ_JET;
    }
    if (IsRenownWeaponJobRecent(g_WeaponJobUncloakedAt[client], RENOWN_WJ_UNCLOAK_SECONDS))
    {
        active |= RENOWN_WJ_WATCH;
    }
    // The bash, or a melee swing at the end of the charge.
    bool charged = TF2_IsPlayerInCondition(client, RENOWN_WJ_COND_CHARGING) || IsRenownWeaponJobRecent(g_WeaponJobChargedAt[client], RENOWN_WJ_CHARGE_SECONDS);
    if (customKill == RENOWN_WJ_CUSTOM_CHARGE_IMPACT || (charged && defindex != -1 && defindex == GetRenownWeaponEntityDefindex(GetPlayerWeaponSlot(client, 2))))
    {
        active |= RENOWN_WJ_CHARGE;
    }
    return active;
}

// Whether the merc steers a sentry gun with the Wrangler.
bool IsRenownSentryWrangled(int client)
{
    int sentry = -1;
    while ((sentry = FindEntityByClassname(sentry, "obj_sentrygun")) != -1)
    {
        if (GetEntPropEnt(sentry, Prop_Send, "m_hBuilder") == client && GetEntProp(sentry, Prop_Send, "m_bPlayerControlled") != 0)
        {
            return true;
        }
    }
    return false;
}

// ---- Conditions -------------------------------------------------------------

// From TF2_OnConditionAdded (invasion_food.inc).
void OnRenownWeaponConditionAdded(int client, TFCond condition)
{
    if (client < 1 || client > MaxClients || !IsRenownWeaponMasteryActive())
    {
        return;
    }
    if (condition == RENOWN_WJ_COND_SAPPED)
    {
        if (IsRenownRobotClient(client))
        {
            CountRenownWeaponJob(FindRenownRobotSapper(client), RENOWN_WJ_SAPPER, RENOWN_WM_COVERED, 1);
        }
        return;
    }
    if (condition == RENOWN_WJ_COND_CLOAKED)
    {
        CountRenownWeaponUse(client, RENOWN_WJ_WATCH);
    }
    else if (condition == RENOWN_WJ_COND_TAUNTING)
    {
        StartRenownWeaponMeal(client);
    }
    else if (condition == RENOWN_WJ_COND_BONKED)
    {
        CountRenownWeaponUse(client, RENOWN_WJ_BONK);
    }
    else if (condition == RENOWN_WJ_COND_CHARGING)
    {
        CountRenownWeaponUse(client, RENOWN_WJ_CHARGE);
    }
    else if (condition == RENOWN_WJ_COND_MINICRITS)
    {
        CountRenownWeaponUse(client, RENOWN_WJ_MINICRITS);
    }
    else if (condition == RENOWN_WJ_COND_PARACHUTE)
    {
        CountRenownWeaponUse(client, RENOWN_WJ_PARACHUTE);
    }
}

// From TF2_OnConditionRemoved (invasion_food.inc).
void OnRenownWeaponConditionRemoved(int client, TFCond condition)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    if (condition == RENOWN_WJ_COND_CLOAKED)
    {
        g_WeaponJobUncloakedAt[client] = GetGameTime();
    }
    else if (condition == RENOWN_WJ_COND_CHARGING)
    {
        g_WeaponJobChargedAt[client] = GetGameTime();
    }
    else if (condition == RENOWN_WJ_COND_TAUNTING)
    {
        EndRenownWeaponMeal(client);
    }
}

// The merc whose sapper is on the robot, or near enough to have caught it
// too: a sapper stuns the robots around its robot.
int FindRenownRobotSapper(int robot)
{
    float at[3], from[3];
    GetClientAbsOrigin(robot, at);
    int builder = -1;
    float nearest = RENOWN_WJ_SAPPER_RANGE;
    int sapper = -1;
    while ((sapper = FindEntityByClassname(sapper, "obj_attachment_sapper")) != -1)
    {
        int owner = GetEntPropEnt(sapper, Prop_Send, "m_hBuilder");
        int host = GetEntPropEnt(sapper, Prop_Send, "m_hBuiltOnEntity");
        if (owner < 1 || owner > MaxClients)
        {
            continue;
        }
        if (host == robot)
        {
            return owner;
        }
        GetEntPropVector(host > 0 ? host : sapper, Prop_Data, "m_vecAbsOrigin", from);
        float distance = GetVectorDistance(at, from);
        if (distance <= nearest)
        {
            nearest = distance;
            builder = owner;
        }
    }
    return builder;
}

// Eating is a taunt with the lunch in hand; taunt 0 is the weapon's own, so
// a conga with a Sandvich is no meal.
void StartRenownWeaponMeal(int client)
{
    g_WeaponJobMeal[client] = -1;
    if (!IsRenownRobotMerc(client) || !IsRenownMvmWaveRunning() || GetEntProp(client, Prop_Send, "m_iTauntIndex") != 0)
    {
        return;
    }
    int defindex = GetRenownWeaponEntityDefindex(GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon"));
    if ((GetRenownWeaponJobs(defindex) & RENOWN_WJ_FOOD) == 0)
    {
        return;
    }
    g_WeaponJobMeal[client] = defindex;
    g_WeaponJobMealHealth[client] = GetClientHealth(client);
    g_WeaponJobMealHurt[client] = 0;
    int record = GetRenownWeaponRecord(client);
    if (record != -1)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_USES, 1);
    }
}

void EndRenownWeaponMeal(int client)
{
    int defindex = g_WeaponJobMeal[client];
    g_WeaponJobMeal[client] = -1;
    if (defindex == -1 || !IsRenownWeaponMasteryActive() || !IsClientInGame(client) || !IsPlayerAlive(client))
    {
        return;
    }
    int record = GetRenownWeaponRecord(client);
    if (record != -1)
    {
        AddRenownWeaponCount(record, defindex, RENOWN_WM_HEALING, GetRenownWeaponMealHealing(g_WeaponJobMealHealth[client], GetClientHealth(client), g_WeaponJobMealHurt[client]));
    }
}
