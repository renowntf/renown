#if defined _RENOWN_HEADS_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_INCLUDED

// Robot heads: a destroyed robot sometimes pops its head, the way TF2's
// robots throw a head gib. The head lies on the ground for 60 seconds,
// outlined, and a merc picks it up by walking over it, or by looking at it and
// calling MEDIC (heads_reach.inc). Every merc gets their own copy: a merc who
// picked it up no longer sees it (the prop and its outline are not sent to
// them), the others still do, and the head goes once every merc who can take
// it has it, or when its time runs out. So nobody steals a head from a
// squadmate. Heads ride in the merc's sack
// (heads_sack.inc) until the run ends or the merc leaves; then the sack goes
// to the API with the merc's sync, which puts the heads in the backpack.
//
// The rules are game-data's (packages/game-data/src/robot-heads.ts): the
// drop chance by the robot's size, the pickup time, the contract event and
// the sack's limit. The constants below mirror them, and a test checks them
// against the fixtures the test runner writes from game-data (heads_tests.inc).
//
//   - A head is the robot's robot log id (robots.inc): one robot in the
//     Collector's Book. Its size is the robot's: a Sentry Buster, a boss
//     (boss health bar), a giant, or a robot. A Tank has no head.
//   - Only robots the defenders destroyed drop heads, and only while a run
//     is on. On an Attack mission those are RED's robots (aot_side.inc).
//   - A charged robot (charge.inc) drops its head more often: a second roll
//     by its charge class, Overcharged 20%, Megacharged 70%, Chaos always
//     (g_RenownTierHeadChance in common.inc). The head is still the robot's
//     own kind, so an Overcharged Soldier drops a Soldier head.
//   - Only mercs pick heads up (IsRenownPlayer on the mercs' team), never a
//     bot.
//   - Contracts can count pick-ups: event "renown_head_collected", with the
//     robot log's filters ("robot", "robot_class", "robot_icon", "giant",
//     "boss", "wave", "attacker_class") and "head_size" (robot, giant, boss
//     or buster).
//
// ConVars: renown_heads (1 on, 0 off) and renown_heads_drop_chance, a test
// override: 0 to 1 is the chance for every robot, -1 (the default) uses the
// size rules.

#define RENOWN_HEAD_SIZE_ROBOT 0
#define RENOWN_HEAD_SIZE_GIANT 1
#define RENOWN_HEAD_SIZE_BOSS 2
#define RENOWN_HEAD_SIZE_BUSTER 3
#define RENOWN_HEAD_SIZE_COUNT 4
// Keep in step with HEAD_PICKUP_SECONDS and HEAD_PICKUP_EVENT in robot-heads.ts.
#define RENOWN_HEAD_PICKUP_SECONDS 60.0
#define RENOWN_HEAD_EVENT "renown_head_collected"
// The last seconds of a head's life, while it fades out.
#define RENOWN_HEAD_FADE_SECONDS 4.0
#define RENOWN_HEAD_TICK 0.1
// Heads on the ground at once; past it the oldest goes.
#define RENOWN_HEAD_MAX_LIVE 48
// Takers remembered per head: more than join and leave in its 60 seconds.
#define RENOWN_HEAD_TAKERS 32
// How close a merc must come: their feet within this many units sideways,
// and the head between their feet and the top of their head.
#define RENOWN_HEAD_REACH 48.0
#define RENOWN_HEAD_REACH_BELOW 24.0
#define RENOWN_HEAD_REACH_ABOVE 96.0
#define RENOWN_HEAD_SOUND_DROP "ui/item_robot_arm_drop.wav"
#define RENOWN_HEAD_SOUND_PICKUP "ui/item_robot_arm_pickup.wav"
// "+1 Giant Soldier head [Giant] (3 in your sack)": the size tag in the
// size's colour, the same colour as the head's outline and its backpack cell.
#define RENOWN_HEAD_PICKUP_LINE "+1 {collectors}%s{reset} head %s[%s]{reset} ({value}%d{reset} in your sack)"
// Mirrors HEAD_SIZES and HEAD_SIZE_RULES in robot-heads.ts. The drop chance
// is in thousandths: 60 is 6%.
char g_RenownHeadSizeIds[RENOWN_HEAD_SIZE_COUNT][] = { "robot", "giant", "boss", "buster" };
int g_RenownHeadDropPermille[RENOWN_HEAD_SIZE_COUNT] = { 60, 400, 1000, 250 };
// One colour per size, as in the backpack (backpack.css): BLU steel for a
// robot, orange for a giant, gold for a boss, red for a Sentry Buster.
char g_RenownHeadSizeLabels[RENOWN_HEAD_SIZE_COUNT][] = { "Robot", "Giant", "Boss", "Sentry Buster" };
char g_RenownHeadGlowColors[RENOWN_HEAD_SIZE_COUNT][] = { "143 180 204 255", "240 147 74 255", "231 181 59 255", "224 122 108 255" };
char g_RenownHeadChatColors[RENOWN_HEAD_SIZE_COUNT][] = { "\x078FB4CC", "\x07F0934A", "\x07E7B53B", "\x07E07A6C" };

ConVar g_CvarHeads;
ConVar g_CvarHeadsDropChance;

// The heads on the ground. A slot is free when its reference is invalid.
int g_HeadRef[RENOWN_HEAD_MAX_LIVE];
int g_HeadGlow[RENOWN_HEAD_MAX_LIVE];
float g_HeadBornAt[RENOWN_HEAD_MAX_LIVE];
int g_HeadRobot[RENOWN_HEAD_MAX_LIVE];
int g_HeadClass[RENOWN_HEAD_MAX_LIVE];
int g_HeadSize[RENOWN_HEAD_MAX_LIVE];
bool g_HeadGiant[RENOWN_HEAD_MAX_LIVE];
bool g_HeadBoss[RENOWN_HEAD_MAX_LIVE];
char g_HeadIcon[RENOWN_HEAD_MAX_LIVE][RENOWN_ROBOT_ICON_LENGTH];
// Which mercs picked up the head in a slot: it is hidden from them.
bool g_HeadTaken[RENOWN_HEAD_MAX_LIVE][MAXPLAYERS + 1];
// Their Steam account ids, for a merc who comes back while it still lies there.
int g_HeadTakers[RENOWN_HEAD_MAX_LIVE][RENOWN_HEAD_TAKERS];
int g_HeadTakerCount[RENOWN_HEAD_MAX_LIVE];
// The slot + 1 of a head prop or its outline, by entity index (0 for none),
// so the transmit hook finds its head at once.
int g_HeadSlotOfEntity[2049];
Handle g_HeadTimer;

#include "renown/heads_props.inc"
#include "renown/heads_reach.inc"

void InitRenownHeads()
{
    g_CvarHeads = CreateConVar("renown_heads", "1", "Destroyed robots sometimes drop their heads for the mercs to collect", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarHeadsDropChance = CreateConVar("renown_heads_drop_chance", "-1", "Test override: the chance from 0 to 1 that any robot drops its head; -1 uses the size rules", 0, true, -1.0, true, 1.0);
    RegAdminCmd("sm_renown_heads", CommandRenownHeads, ADMFLAG_GENERIC, "List the robot heads on the ground and every merc's sack");
    InitRenownHeadReach();
    ResetRenownHeadSlots();
#if defined RENOWN_TESTS
    InitRenownHeadLiveTests();
#endif
}

void RenownHeadsMapStart()
{
    // Entities and timers are gone with the old map.
    g_HeadTimer = null;
    ResetRenownHeadSlots();
    RenownHeadReachMapStart();
    PrecacheSound(RENOWN_HEAD_SOUND_DROP, true);
    PrecacheSound(RENOWN_HEAD_SOUND_PICKUP, true);
    PrecacheModel(RENOWN_HEAD_MODEL_BUSTER, true);
    for (int classIndex = 1; classIndex < sizeof(g_RenownHeadModels); classIndex++)
    {
        PrecacheModel(g_RenownHeadModels[classIndex], true);
        if (g_RenownHeadGiantModels[classIndex][0] != '\0')
        {
            PrecacheModel(g_RenownHeadGiantModels[classIndex], true);
        }
    }
}

void ResetRenownHeadSlots()
{
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        g_HeadRef[slot] = INVALID_ENT_REFERENCE;
        g_HeadGlow[slot] = INVALID_ENT_REFERENCE;
        ClearRenownHeadTaken(slot);
    }
    for (int entity = 0; entity < sizeof(g_HeadSlotOfEntity); entity++)
    {
        g_HeadSlotOfEntity[entity] = 0;
    }
}

void ClearRenownHeadTaken(int slot)
{
    g_HeadTakerCount[slot] = 0;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_HeadTaken[slot][client] = false;
    }
}

void TakeRenownHeadCopy(int client, int slot)
{
    g_HeadTaken[slot][client] = true;
    AddRenownHeadTaker(slot, GetSteamAccountID(client, false));
}

// A bot has no account (0) and is not remembered.
void AddRenownHeadTaker(int slot, int account)
{
    if (account != 0 && g_HeadTakerCount[slot] < RENOWN_HEAD_TAKERS)
    {
        g_HeadTakers[slot][g_HeadTakerCount[slot]++] = account;
    }
}

bool IsRenownHeadTaker(int slot, int account)
{
    for (int index = 0; index < g_HeadTakerCount[slot]; index++)
    {
        if (g_HeadTakers[slot][index] == account)
        {
            return true;
        }
    }
    return false;
}

// A merc left: whoever takes their client slot next sees every head, but the
// merc's own account stays with the heads they took.
void ForgetRenownHeadsTakenBy(int client)
{
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        g_HeadTaken[slot][client] = false;
    }
}

bool AreRenownHeadsOn()
{
    return g_CvarHeads != null && GetConVarBool(g_CvarHeads) && g_RunActive && IsRenownRobotLogActive() && !IsRenownPlayerMissionMap();
}

// The size of a robot's head: a Sentry Buster, a boss, a giant or a robot.
// Mirrors headSizeOf in robot-heads.ts. The Collector's Book files both Steel
// Gauntlets as giants, and TF2 does not mark them as such.
int GetRenownHeadSize(const char[] icon, bool giant, bool boss, const char[] robotId = "")
{
    if (StrEqual(icon, "sentry_buster"))
    {
        return RENOWN_HEAD_SIZE_BUSTER;
    }
    if (boss)
    {
        return RENOWN_HEAD_SIZE_BOSS;
    }
    bool gauntlet = StrEqual(robotId, "steel-gauntlet") || StrEqual(robotId, "steel-gauntlet-pusher");
    return giant || gauntlet ? RENOWN_HEAD_SIZE_GIANT : RENOWN_HEAD_SIZE_ROBOT;
}

// The chance in thousandths that a robot of this size and charge class drops
// its head. A charged robot gets a second roll on top of its size's, so the
// two chances combine: 6% and 20% make 24.8%. Mirrors headDropChance in
// robot-heads.ts.
int GetRenownHeadDropPermille(int size, RenownTier tier = Tier_Civilian)
{
    float forced = g_CvarHeadsDropChance != null ? GetConVarFloat(g_CvarHeadsDropChance) : -1.0;
    if (forced >= 0.0)
    {
        return RoundToNearest(forced * 1000.0);
    }
    int first = g_RenownHeadDropPermille[size];
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return first;
    }
    return first + ((1000 - first) * g_RenownTierHeadChance[tier] + 50) / 100;
}

bool RollRenownHeadDrop(int size, RenownTier tier = Tier_Civilian)
{
    int permille = GetRenownHeadDropPermille(size, tier);
    return permille > 0 && GetRandomInt(1, 1000) <= permille;
}

// From the robot log's death handler (robots_counts.inc), with the robot
// already identified and before its slot is cleared.
void OnRenownHeadRobotDeath(int victim, int robot, bool byDefenders)
{
    if (robot == -1 || !byDefenders || !AreRenownHeadsOn())
    {
        return;
    }
    int size = GetRenownHeadSize(g_RobotClientIcon[victim], g_RobotClientGiant[victim], g_RobotClientBoss[victim], g_RobotIds[robot]);
    // The robot log reads a death before the charge is cleared (events.inc),
    // so the robot's charge class is still known here.
    RenownTier tier = IsThreatClient(victim) ? GetThreatTier(victim) : Tier_Civilian;
    if (!RollRenownHeadDrop(size, tier))
    {
        return;
    }
    float origin[3];
    GetClientEyePosition(victim, origin);
    // A contract for giants' heads counts every head tagged Giant.
    bool giant = g_RobotClientGiant[victim] || size == RENOWN_HEAD_SIZE_GIANT;
    SpawnRenownHead(origin, robot, g_RobotClientClass[victim], size, giant, g_RobotClientBoss[victim], g_RobotClientIcon[victim]);
}

// Every tick: each merc on a head picks up their copy, a head every merc has
// goes, an old head fades and goes.
public Action Timer_RenownHeads(Handle timer)
{
    int live = 0;
    float now = GetGameTime();
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        int entity = EntRefToEntIndex(g_HeadRef[slot]);
        if (entity == INVALID_ENT_REFERENCE)
        {
            continue;
        }
        float age = now - g_HeadBornAt[slot];
        if (age >= RENOWN_HEAD_PICKUP_SECONDS)
        {
            RenownTrace("head_faded", "slot=%d robot=%s age=%.1f", slot, g_RobotIds[g_HeadRobot[slot]], age);
            RemoveRenownHead(slot);
            continue;
        }
        KeepRenownHeadChecked(entity);
        KeepRenownHeadChecked(EntRefToEntIndex(g_HeadGlow[slot]));
        CollectRenownHeadCopies(entity, slot);
        if (!IsRenownHeadWanted(slot))
        {
            RenownTrace("head_done", "slot=%d robot=%s age=%.1f", slot, g_RobotIds[g_HeadRobot[slot]], age);
            RemoveRenownHead(slot);
            continue;
        }
        KeepRenownHeadReachable(entity, slot, now);
        FadeRenownHead(entity, RENOWN_HEAD_PICKUP_SECONDS - age);
        live++;
    }
    ShowRenownHeadCalls(now, live == 0);
    if (live == 0)
    {
        g_HeadTimer = null;
        return Plugin_Stop;
    }
    return Plugin_Continue;
}

// A merc who may have a copy of the head in this slot: on the mercs' team,
// not taken yet, and their sack has room for it. Dead mercs count, since
// they may respawn in time.
bool CanRenownMercTakeHead(int client, int slot)
{
    // A workshop mission pays nothing: the heads that lie there go.
    if (IsRenownPlayerMissionMap())
    {
        return false;
    }
    if (!IsRenownPlayer(client) || GetClientTeam(client) != RenownMercTeam() || g_HeadTaken[slot][client])
    {
        return false;
    }
    if (IsRenownHeadTaker(slot, GetSteamAccountID(client, false)))
    {
        // They took it, left and came back: hidden from them again.
        g_HeadTaken[slot][client] = true;
        return false;
    }
    return CanRenownSackTake(client, g_RobotIds[g_HeadRobot[slot]], g_HeadSize[slot]);
}

// Whether any merc in the server can still take a copy of this head.
bool IsRenownHeadWanted(int slot)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (CanRenownMercTakeHead(client, slot))
        {
            return true;
        }
    }
    return false;
}

// Every living merc standing on the head who has no copy yet takes one.
// Returns how many did.
int CollectRenownHeadCopies(int entity, int slot)
{
    float head[3];
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", head);
    int taken = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!CanRenownMercTakeHead(client, slot) || !IsPlayerAlive(client) || !IsRenownMercOnHead(client, head))
        {
            continue;
        }
        TakeRenownHeadCopy(client, slot);
        CollectRenownHead(client, slot);
        taken++;
    }
    return taken;
}

bool IsRenownMercOnHead(int client, const float head[3])
{
    float feet[3];
    GetClientAbsOrigin(client, feet);
    return IsRenownHeadAtFeet(feet, head);
}

// The feet within reach of the head sideways, and the head between them and
// the top of the merc's head.
bool IsRenownHeadAtFeet(const float feet[3], const float head[3])
{
    float rise = head[2] - feet[2];
    if (rise < -RENOWN_HEAD_REACH_BELOW || rise > RENOWN_HEAD_REACH_ABOVE)
    {
        return false;
    }
    float dx = head[0] - feet[0];
    float dy = head[1] - feet[1];
    return dx * dx + dy * dy <= RENOWN_HEAD_REACH * RENOWN_HEAD_REACH;
}

// The head prop and its outline are not sent to a merc who took their copy.
// Both are hidden: an outline sent to a client would bring its head along.
public Action OnRenownHeadTransmit(int entity, int client)
{
    int flags = GetEdictFlags(entity);
    if ((flags & FL_EDICT_ALWAYS) != 0)
    {
        SetEdictFlags(entity, flags & ~FL_EDICT_ALWAYS);
    }
    if (entity < 0 || entity >= sizeof(g_HeadSlotOfEntity) || client < 1 || client > MaxClients)
    {
        return Plugin_Continue;
    }
    int slot = g_HeadSlotOfEntity[entity] - 1;
    return slot >= 0 && g_HeadTaken[slot][client] ? Plugin_Handled : Plugin_Continue;
}

// The merc picked up the head in this slot: into the sack, a chat line, a
// sound, and the contract event.
void CollectRenownHead(int client, int slot)
{
    int robot = g_HeadRobot[slot];
    int size = g_HeadSize[slot];
    int inSack = AddRenownHeadToSack(client, g_RobotIds[robot], size);
    char label[96];
    GetRenownHeadLabel(robot, size, label, sizeof(label));
    RenownChat(client, RENOWN_HEAD_PICKUP_LINE, label, g_RenownHeadChatColors[size], g_RenownHeadSizeLabels[size], inSack);
    EmitSoundToClient(client, RENOWN_HEAD_SOUND_PICKUP);
    // A test build prints the chat line as the merc reads it.
    char line[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat(RENOWN_HEAD_PICKUP_LINE, line, sizeof(line), false);
    Format(line, sizeof(line), line, label, "", g_RenownHeadSizeLabels[size], inSack);
    RenownTrace("head_pickup", "client=%d robot=%s size=%s chat=%s", client, g_RobotIds[robot], g_RenownHeadSizeIds[size], line);
    bool credited[MAXPLAYERS + 1];
    credited[client] = true;
    AdvanceRenownRobotContracts(RENOWN_HEAD_EVENT, robot, g_HeadClass[slot], g_HeadGiant[slot], g_HeadBoss[slot], g_HeadIcon[slot], credited, g_RenownHeadSizeIds[size]);
}

// "Giant Rapid Fire Soldier", or "Giant Soldier" for a giant with no name
// of its own (the robot log names it after its class).
void GetRenownHeadLabel(int robot, int size, char[] label, int maxlen)
{
    bool unnamed = StrEqual(g_RobotIds[robot], g_RobotClassIds[g_RobotClass[robot]]);
    if (unnamed && (size == RENOWN_HEAD_SIZE_GIANT || size == RENOWN_HEAD_SIZE_BOSS))
    {
        FormatEx(label, maxlen, "Giant %s", g_RobotNames[robot]);
        return;
    }
    strcopy(label, maxlen, g_RobotNames[robot]);
}

public Action CommandRenownHeads(int client, int args)
{
    RenownReply(client, "Sent to your console");
    RenownConsole(client, "Robot heads %s, drop chance override %.2f", AreRenownHeadsOn() ? "on" : "off", GetConVarFloat(g_CvarHeadsDropChance));
    float now = GetGameTime();
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        int entity = EntRefToEntIndex(g_HeadRef[slot]);
        if (entity == INVALID_ENT_REFERENCE)
        {
            continue;
        }
        char model[PLATFORM_MAX_PATH];
        GetEntPropString(entity, Prop_Data, "m_ModelName", model, sizeof(model));
        float origin[3];
        GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", origin);
        int taken = 0;
        for (int merc = 1; merc <= MaxClients; merc++)
        {
            if (g_HeadTaken[slot][merc])
            {
                taken++;
            }
        }
        RenownConsole(client, "head %d: %s (%s) %s scale %.2f at %.0f %.0f %.0f, %.1fs old, %d copies taken", slot, g_RobotIds[g_HeadRobot[slot]], g_RenownHeadSizeIds[g_HeadSize[slot]], model, GetEntPropFloat(entity, Prop_Send, "m_flModelScale"), origin[0], origin[1], origin[2], now - g_HeadBornAt[slot], taken);
    }
    ReplyRenownHeadSacks(client);
    return Plugin_Handled;
}

#include "renown/heads_sack.inc"
