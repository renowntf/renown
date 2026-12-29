#if defined _RENOWN_CLASS_STATS_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_STATS_INCLUDED

// Class stats (renowntf/renown#63): what each class does that no other stat
// counts. They are MvM stats (mvm_stats.inc), so SQLite, the sync and the run
// scoreboard carry them like the rest; the keys are game-data's
// CLASS_STAT_KEYS (packages/game-data/src/class-stat-keys.ts). The stats of a
// class that were already counted (headshots, backstabs, UberCharges, shield,
// marks, buildings, sentry kills) stay where they are.
//
// Everything here comes from an event or a user message TF2 sends once per
// thing done. Nothing runs per frame, per bullet or per hit.

// The first of them in RenownMvmStat; every stat from it on is one of them.
#define RENOWN_FIRST_CLASS_STAT MvmStat_RobotsMilked

// CTFMinigun::AttackEnemyProjectiles: how far a Heavy shoots projectiles
// down, how far from the middle of his aim, and what the message rounds off.
#define RENOWN_CLASS_MINIGUN_REACH 300.0
#define RENOWN_CLASS_MINIGUN_WIDTH 38.0
#define RENOWN_CLASS_MINIGUN_SLACK 2.0
// m_iWeaponState of a minigun: 2 fires, 3 spins.
#define RENOWN_CLASS_MINIGUN_FIRING 2
#define RENOWN_CLASS_MINIGUN_SPINNING 3

// The API said it knows these stats ("classStats" in its sync answer). An
// older one refuses a sync with a key it does not know, so they stay here
// until it does; the totals are kept, so nothing is lost by waiting.
bool g_RenownClassStatsTaken;

void InitRenownClassStats()
{
    HookEventEx("object_deflected", Event_RenownClassStatDeflect, EventHookMode_Post);
    if (GetUserMessageType() != UM_BitBuf)
    {
        return;
    }
    UserMsg shotDown = GetUserMessageId("BreakModelRocketDud");
    if (shotDown != INVALID_MESSAGE_ID)
    {
        HookUserMessage(shotDown, OnRenownClassStatShotDown);
    }
}

bool IsRenownMvmStatSent(RenownMvmStat stat)
{
    return stat < RENOWN_FIRST_CLASS_STAT || g_RenownClassStatsTaken;
}

#if defined _ripext_included_
void ReadRenownClassStatsTaken(HTTPResponse response)
{
    g_RenownClassStatsTaken = response.Data != null && GetRenownJsonBool(view_as<JSONObject>(response.Data), "classStats");
}
#endif

// A failed sync may be an API that was put back to an older version: the next
// sync goes without the class stats, and its answer says whether to send them.
void ForgetRenownClassStatsTaken()
{
    g_RenownClassStatsTaken = false;
}

// One more for a merc of that class, in a wave only.
void AddRenownClassStat(int client, TFClassType class, RenownMvmStat stat)
{
    if (IsRenownPlayer(client) && TF2_GetPlayerClass(client) == class && IsRenownWaveCounting() && !IsRenownProgressPaused(client))
    {
        AddMvmStat(client, stat, 1);
    }
}

// ---- From the weapon mastery hooks (weapons_jobs_events.inc) ----------------

// PlayerJarated on a robot: Mad Milk is a Scout's, Jarate a Sniper's. The gas
// of a Pyro sends it too and counts for neither.
void CountRenownClassStatJar(int attacker)
{
    AddRenownClassStat(attacker, TFClass_Scout, MvmStat_RobotsMilked);
    AddRenownClassStat(attacker, TFClass_Sniper, MvmStat_RobotsJarated);
}

void CountRenownClassStatBanner(int owner)
{
    AddRenownClassStat(owner, TFClass_Soldier, MvmStat_BannersDeployed);
}

void CountRenownClassStatAlly(int owner)
{
    AddRenownClassStat(owner, TFClass_Soldier, MvmStat_AlliesBuffed);
}

void CountRenownClassStatSap(int spy)
{
    AddRenownClassStat(spy, TFClass_Spy, MvmStat_RobotsSapped);
}

// ---- Kills ------------------------------------------------------------------

// The swords that take heads: the Eyelander, the Horseless Headless
// Horsemann's Headtaker, Nessie's Nine Iron and the Festive Eyelander.
bool IsRenownHeadSword(int defindex)
{
    return defindex == 132 || defindex == 266 || defindex == 482 || defindex == 1082;
}

// The kill was made with the weapon the merc has in that slot, and that
// weapon is of this kind. The event names the weapon by its item index.
bool IsRenownClassSlotKill(int client, int slot, const char[] kind, int defindex)
{
    int weapon = GetPlayerWeaponSlot(client, slot);
    if (weapon <= MaxClients || GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex") != defindex)
    {
        return false;
    }
    char className[64];
    return GetEntityClassname(weapon, className, sizeof(className)) && StrEqual(className, kind);
}

// From CountRenownMvmRobotKill.
void CountRenownClassStatKill(int client, Event event)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int defindex = event.GetInt("weapon_def_index", -1);
    TFClassType class = TF2_GetPlayerClass(client);
    if (class == TFClass_DemoMan)
    {
        if (IsRenownHeadSword(defindex))
        {
            AddRenownClassStat(client, class, MvmStat_HeadsCollected);
        }
        else if (IsRenownClassSlotKill(client, 1, "tf_weapon_pipebomblauncher", defindex))
        {
            AddRenownClassStat(client, class, MvmStat_StickybombKills);
        }
    }
    else if (class == TFClass_Heavy && IsRenownClassSlotKill(client, 0, "tf_weapon_minigun", defindex))
    {
        AddRenownClassStat(client, class, MvmStat_MinigunKills);
    }
}

// ---- Pyro -------------------------------------------------------------------

// TF2 sends one for each thing an airblast turned: "ownerid" had it before.
// The entity is the projectile, or the player who was pushed.
public void Event_RenownClassStatDeflect(Event event, const char[] name, bool dontBroadcast)
{
    int pyro = GetClientOfUserId(event.GetInt("userid"));
    int previous = GetClientOfUserId(event.GetInt("ownerid"));
    if (pyro < 1 || previous < 1 || !IsRenownWeaponRobot(previous))
    {
        return;
    }
    int entity = event.GetInt("object_entindex");
    bool pushed = entity >= 1 && entity <= MaxClients;
    AddRenownClassStat(pyro, TFClass_Pyro, pushed ? MvmStat_RobotsAirblasted : MvmStat_ProjectilesReflected);
}

// ---- Heavy ------------------------------------------------------------------

// TF2 fires no event when a minigun shoots a rocket down. It does send the
// clients where to drop the pieces, in the same moment.
public Action OnRenownClassStatShotDown(UserMsg message, BfRead data, const int[] players, int playersNum, bool reliable, bool init)
{
    float origin[3];
    data.ReadShort();
    data.ReadVecCoord(origin);
    int heavy = FindRenownShotDownHeavy(origin);
    if (heavy != -1)
    {
        AddRenownClassStat(heavy, TFClass_Heavy, MvmStat_ProjectilesDestroyed);
    }
    return Plugin_Continue;
}

// The Heavy whose running minigun reaches that point: the one it is nearest
// to the middle of his aim for. -1 when nobody's does.
int FindRenownShotDownHeavy(const float point[3])
{
    int found = -1;
    float nearest = RENOWN_CLASS_MINIGUN_WIDTH + RENOWN_CLASS_MINIGUN_SLACK;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || TF2_GetPlayerClass(client) != TFClass_Heavy || !IsPlayerAlive(client) || !IsRenownMinigunRunning(client))
        {
            continue;
        }
        float eye[3], angles[3], look[3];
        GetClientEyePosition(client, eye);
        GetClientEyeAngles(client, angles);
        GetAngleVectors(angles, look, NULL_VECTOR, NULL_VECTOR);
        float distance = GetRenownAimDistance(eye, look, RENOWN_CLASS_MINIGUN_REACH, point);
        if (distance <= nearest)
        {
            nearest = distance;
            found = client;
        }
    }
    return found;
}

bool IsRenownMinigunRunning(int client)
{
    int weapon = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
    if (weapon <= MaxClients || !HasEntProp(weapon, Prop_Send, "m_iWeaponState"))
    {
        return false;
    }
    int running = GetEntProp(weapon, Prop_Send, "m_iWeaponState");
    return running == RENOWN_CLASS_MINIGUN_FIRING || running == RENOWN_CLASS_MINIGUN_SPINNING;
}

// How far a point is from a line that starts at `start`, runs along `look`
// (length 1) and ends after `reach` units.
float GetRenownAimDistance(const float start[3], const float look[3], float reach, const float point[3])
{
    float offset[3], nearest[3];
    SubtractVectors(point, start, offset);
    float along = GetVectorDotProduct(offset, look);
    if (along < 0.0)
    {
        along = 0.0;
    }
    else if (along > reach)
    {
        along = reach;
    }
    for (int axis = 0; axis < 3; axis++)
    {
        nearest[axis] = start[axis] + look[axis] * along;
    }
    return GetVectorDistance(nearest, point);
}
