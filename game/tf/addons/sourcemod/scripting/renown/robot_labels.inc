#if defined _RENOWN_ROBOT_LABELS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_LABELS_INCLUDED

// Names over charged robots (renowntf/renown#186): "Overcharged",
// "Australium" or "Cursed" in the class's colour, and a Cursed robot's two
// Curses on the line below. TF2 draws the text itself (point_worldtext), turned
// to whoever looks, and walls hide it like anything else in the map.
//
// One entity for each robot: point_worldtext has one colour for its whole
// text, so the Curses have the class's colour too. An entity whose robot is
// gone is kept empty and goes to the next charged robot of the wave. No label
// on a Spy that is cloaked or disguised: it would give him away.
//
// charge.inc shows a label at once, charge_look.inc takes it away at death.
// The timer here does the rest: cloaks, team changes and robots that grow.
//
// Included from last_robots.inc, which starts and stops the timer.

#define RENOWN_ROBOT_LABELS_CLASS "point_worldtext"
#define RENOWN_ROBOT_LABELS_TICK 0.25
// The most renown_robot_labels_max can be.
#define RENOWN_ROBOT_LABELS_LIMIT 32
#define RENOWN_ROBOT_LABELS_TEXT 64
// TF2 Build with a black outline. Its material is depth tested: walls hide it.
#define RENOWN_ROBOT_LABELS_FONT "0"
// Units from a robot's feet to the top of its head at scale 1.
#define RENOWN_ROBOT_LABELS_STANDING 82.0
#define RENOWN_ROBOT_LABELS_DUCKED 62.0
// The text grows with the robot, between these.
#define RENOWN_ROBOT_LABELS_SCALE_MIN 0.75
#define RENOWN_ROBOT_LABELS_SCALE_MAX 2.0
// Letters such as "g" reach this part of the size below their line.
#define RENOWN_ROBOT_LABELS_DESCENT 0.1
// Smaller moves than this (units) are not worth a network update.
#define RENOWN_ROBOT_LABELS_MOVE 0.1
// With too few free edicts, the next try is this many seconds later.
#define RENOWN_ROBOT_LABELS_RETRY 1.0

ConVar g_CvarRobotLabels;
ConVar g_CvarRobotLabelsMax;
ConVar g_CvarRobotLabelsReserve;
ConVar g_CvarRobotLabelsSize;
ConVar g_CvarRobotLabelsGap;
ConVar g_CvarRobotLabelsOrientation;
Handle g_RobotLabelsTimer;
float g_RobotLabelsRetryAt;
// The entities, as references (0: none), and the robot each one is over (0:
// nobody, ready for the next).
int g_RobotLabelRefs[RENOWN_ROBOT_LABELS_LIMIT];
int g_RobotLabelOwner[RENOWN_ROBOT_LABELS_LIMIT];
char g_RobotLabelText[RENOWN_ROBOT_LABELS_LIMIT][RENOWN_ROBOT_LABELS_TEXT];
float g_RobotLabelHeight[RENOWN_ROBOT_LABELS_LIMIT];
float g_RobotLabelSize[RENOWN_ROBOT_LABELS_LIMIT];

#include "renown/robot_labels_log.inc"

void InitRenownRobotLabels()
{
    g_CvarRobotLabels = CreateConVar("renown_robot_labels", "1", "The class and Curses of a charged robot in text over its head (0: off)", _, true, 0.0, true, 1.0);
    g_CvarRobotLabelsMax = CreateConVar("renown_robot_labels_max", "24", "The most robot labels at once, each is one entity", _, true, 0.0, true, float(RENOWN_ROBOT_LABELS_LIMIT));
    g_CvarRobotLabelsReserve = CreateConVar("renown_robot_labels_reserve", "400", "No new robot label with this many free edicts or fewer", _, true, 0.0, true, 2048.0);
    g_CvarRobotLabelsSize = CreateConVar("renown_robot_labels_size", "7.5", "The text size of a robot label on a robot of normal size, in units", _, true, 1.0, true, 50.0);
    g_CvarRobotLabelsGap = CreateConVar("renown_robot_labels_gap", "4", "Units between a robot's head and its label", _, true, 0.0, true, 100.0);
    g_CvarRobotLabelsOrientation = CreateConVar("renown_robot_labels_orientation", "1", "How a new robot label faces who looks: 1 always, 2 always but upright", _, true, 1.0, true, 2.0);
}

void StartRenownRobotLabelsTimer()
{
    if (g_RobotLabelsTimer == null)
    {
        g_RobotLabelsTimer = CreateTimer(RENOWN_ROBOT_LABELS_TICK, Timer_RenownRobotLabels, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownRobotLabelsTimer()
{
    if (g_RobotLabelsTimer != null)
    {
        KillTimer(g_RobotLabelsTimer);
        g_RobotLabelsTimer = null;
    }
    CloseRenownRobotLabelsWave();
    KillRenownRobotLabels(false);
}

// After a map change the timer is already gone (TIMER_FLAG_NO_MAPCHANGE), and
// so are the entities.
void ForgetRenownRobotLabelsTimer()
{
    g_RobotLabelsTimer = null;
    g_RobotLabelsTicks = 0;
    g_RobotLabelsRetryAt = 0.0;
    CloseRenownRobotLabelsWave();
    for (int slot = 0; slot < RENOWN_ROBOT_LABELS_LIMIT; slot++)
    {
        ForgetRenownRobotLabelSlot(slot);
    }
}

// ---- Rules ---------------------------------------------------------------------
// Pure, so the test build checks them (robot_labels_tests.inc).

// The class, and the Curses below it. Returns how many lines, 0 for a stock
// robot.
int BuildRenownRobotLabel(RenownTier tier, int traits, char[] text, int maxlen)
{
    text[0] = '\0';
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return 0;
    }
    strcopy(text, maxlen, g_RenownTierLabels[tier]);
    if (tier != Tier_Chaos)
    {
        return 1;
    }
    int lines = 1;
    for (int trait = 0; trait < view_as<int>(Chaos_Count); trait++)
    {
        if ((traits & (1 << trait)) == 0)
        {
            continue;
        }
        StrCat(text, maxlen, lines == 1 ? "\n" : ", ");
        StrCat(text, maxlen, g_RenownChaosTraitLabels[trait]);
        lines = 2;
    }
    return lines;
}

float GetRenownRobotLabelSize(float base, float scale)
{
    if (scale < RENOWN_ROBOT_LABELS_SCALE_MIN)
    {
        return base * RENOWN_ROBOT_LABELS_SCALE_MIN;
    }
    return base * (scale > RENOWN_ROBOT_LABELS_SCALE_MAX ? RENOWN_ROBOT_LABELS_SCALE_MAX : scale);
}

// Units from the robot's feet to the text's first line: the lines below it end
// `gap` over the head, however many there are.
float GetRenownRobotLabelHeight(float scale, bool ducked, float gap, float size, int lines)
{
    float head = (ducked ? RENOWN_ROBOT_LABELS_DUCKED : RENOWN_ROBOT_LABELS_STANDING) * scale;
    return head + gap + size * RENOWN_ROBOT_LABELS_DESCENT + size * float(lines - 1);
}

bool HasRenownRobotLabelRoom(int used, int most, int reserve)
{
    return most - used > reserve;
}

// ---- The entities ----------------------------------------------------------------

int CountRenownEdicts()
{
    int most = GetMaxEntities();
    int used = 0;
    for (int entity = 0; entity < most; entity++)
    {
        if (IsValidEdict(entity))
        {
            used++;
        }
    }
    return used;
}

void ForgetRenownRobotLabelSlot(int slot)
{
    g_RobotLabelRefs[slot] = 0;
    g_RobotLabelOwner[slot] = 0;
    g_RobotLabelText[slot][0] = '\0';
    g_RobotLabelHeight[slot] = 0.0;
    g_RobotLabelSize[slot] = 0.0;
}

// The slot's entity, or -1. TF2 removes them all when a wave starts over, and
// one goes with its robot when that leaves the server: the slot is free then.
int GetRenownRobotLabelEntity(int slot)
{
    if (g_RobotLabelRefs[slot] == 0)
    {
        return -1;
    }
    int entity = EntRefToEntIndex(g_RobotLabelRefs[slot]);
    if (entity <= MaxClients || !IsValidEntity(entity))
    {
        ForgetRenownRobotLabelSlot(slot);
        return -1;
    }
    return entity;
}

int FindRenownRobotLabelSlot(int client)
{
    // Owner 0 is an entity that waits for a robot.
    if (client < 1)
    {
        return -1;
    }
    for (int slot = 0; slot < RENOWN_ROBOT_LABELS_LIMIT; slot++)
    {
        if (g_RobotLabelOwner[slot] == client && GetRenownRobotLabelEntity(slot) != -1)
        {
            return slot;
        }
    }
    return -1;
}

int CountRenownRobotLabels()
{
    int count = 0;
    for (int slot = 0; slot < RENOWN_ROBOT_LABELS_LIMIT; slot++)
    {
        if (g_RobotLabelOwner[slot] != 0 && GetRenownRobotLabelEntity(slot) != -1)
        {
            count++;
        }
    }
    return count;
}

// An empty label for this robot, one that is ready before a new one. -1 when
// there are enough of them or the map has too few free edicts.
int TakeRenownRobotLabelSlot(int client)
{
    int most = g_CvarRobotLabelsMax.IntValue;
    int made = 0;
    int ready = -1;
    int empty = -1;
    for (int slot = 0; slot < RENOWN_ROBOT_LABELS_LIMIT; slot++)
    {
        if (GetRenownRobotLabelEntity(slot) == -1)
        {
            empty = empty == -1 ? slot : empty;
            continue;
        }
        made++;
        if (g_RobotLabelOwner[slot] == 0 && ready == -1)
        {
            ready = slot;
        }
    }
    if (ready != -1 && made <= most)
    {
        g_RobotLabelOwner[ready] = client;
        return ready;
    }
    if (empty == -1 || made >= most || !MakeRenownRobotLabel(empty))
    {
        return -1;
    }
    g_RobotLabelOwner[empty] = client;
    return empty;
}

bool MakeRenownRobotLabel(int slot)
{
    float now = GetGameTime();
    if (now < g_RobotLabelsRetryAt)
    {
        return false;
    }
    int used = CountRenownEdicts();
    NoteRenownRobotLabelEdicts(used);
    if (!HasRenownRobotLabelRoom(used, GetMaxEntities(), g_CvarRobotLabelsReserve.IntValue))
    {
        g_RobotLabelsRetryAt = now + RENOWN_ROBOT_LABELS_RETRY;
        return false;
    }
    int entity = CreateEntityByName(RENOWN_ROBOT_LABELS_CLASS);
    if (entity == -1)
    {
        g_RobotLabelsRetryAt = now + RENOWN_ROBOT_LABELS_RETRY;
        return false;
    }
    char orientation[4];
    IntToString(g_CvarRobotLabelsOrientation.IntValue, orientation, sizeof(orientation));
    DispatchKeyValue(entity, "targetname", "renown_robot_label");
    DispatchKeyValue(entity, "message", "");
    DispatchKeyValue(entity, "font", RENOWN_ROBOT_LABELS_FONT);
    DispatchKeyValue(entity, "orientation", orientation);
    DispatchKeyValue(entity, "rainbow", "0");
    DispatchSpawn(entity);
    ForgetRenownRobotLabelSlot(slot);
    g_RobotLabelRefs[slot] = EntIndexToEntRef(entity);
    return true;
}

void SetRenownRobotLabelText(int slot, int entity, const char[] text)
{
    if (StrEqual(g_RobotLabelText[slot], text))
    {
        return;
    }
    strcopy(g_RobotLabelText[slot], sizeof(g_RobotLabelText[]), text);
    SetVariantString(text);
    AcceptEntityInput(entity, "SetText");
}

// Empty text is not drawn, so the entity can wait for the next robot.
void FreeRenownRobotLabelSlot(int slot)
{
    int entity = GetRenownRobotLabelEntity(slot);
    if (entity == -1)
    {
        return;
    }
    SetRenownRobotLabelText(slot, entity, "");
    AcceptEntityInput(entity, "ClearParent");
    g_RobotLabelOwner[slot] = 0;
    g_RobotLabelHeight[slot] = 0.0;
    g_RobotLabelSize[slot] = 0.0;
}

void KillRenownRobotLabels(bool readyOnly)
{
    for (int slot = 0; slot < RENOWN_ROBOT_LABELS_LIMIT; slot++)
    {
        int entity = GetRenownRobotLabelEntity(slot);
        if (entity == -1 || (readyOnly && g_RobotLabelOwner[slot] != 0))
        {
            continue;
        }
        RemoveEntity(entity);
        ForgetRenownRobotLabelSlot(slot);
    }
}

// ---- A robot's label --------------------------------------------------------------

// Its text and how many lines, or 0 when the robot has no label now.
int ReadRenownRobotLabel(int client, char[] text, int maxlen)
{
    text[0] = '\0';
    if (!IsRenownRobotClient(client) || !IsPlayerAlive(client) || IsRenownRobotLabelHidden(client))
    {
        return 0;
    }
    return BuildRenownRobotLabel(GetThreatTier(client), g_RenownChaosTraits[client], text, maxlen);
}

bool IsRenownRobotLabelHidden(int client)
{
    return TF2_IsPlayerInCondition(client, TFCond_Cloaked)
        || TF2_IsPlayerInCondition(client, TFCond_Stealthed)
        || TF2_IsPlayerInCondition(client, TFCond_Disguising)
        || TF2_IsPlayerInCondition(client, TFCond_Disguised);
}

// A robot was charged just now (charge.inc), or the timer looks at it again.
void UpdateRenownRobotLabel(int client)
{
    if (!g_CvarRobotLabels.BoolValue)
    {
        return;
    }
    int slot = FindRenownRobotLabelSlot(client);
    char text[RENOWN_ROBOT_LABELS_TEXT];
    int lines = ReadRenownRobotLabel(client, text, sizeof(text));
    if (lines == 0)
    {
        if (slot != -1)
        {
            FreeRenownRobotLabelSlot(slot);
        }
        return;
    }
    TrackRenownRobotLabelsWave();
    if (slot == -1)
    {
        slot = TakeRenownRobotLabelSlot(client);
        if (slot == -1)
        {
            NoteRenownRobotLabelSkipped(client);
            return;
        }
        AttachRenownRobotLabel(client, GetRenownRobotLabelEntity(slot));
        NoteRenownRobotLabelShown(client);
    }
    int entity = GetRenownRobotLabelEntity(slot);
    PlaceRenownRobotLabel(client, slot, entity, lines);
    SetRenownRobotLabelText(slot, entity, text);
}

void AttachRenownRobotLabel(int client, int entity)
{
    RenownTier tier = GetThreatTier(client);
    int color[4];
    color[0] = g_TierColors[tier][0];
    color[1] = g_TierColors[tier][1];
    color[2] = g_TierColors[tier][2];
    color[3] = 255;
    SetVariantColor(color);
    AcceptEntityInput(entity, "SetColor");
    SetVariantString("!activator");
    AcceptEntityInput(entity, "SetParent", client, entity);
}

// Its robot may duck, or grow later (the Big and Tiny modifier).
void PlaceRenownRobotLabel(int client, int slot, int entity, int lines)
{
    float scale = GetEntPropFloat(client, Prop_Send, "m_flModelScale");
    bool ducked = (GetEntityFlags(client) & FL_DUCKING) != 0;
    float size = GetRenownRobotLabelSize(g_CvarRobotLabelsSize.FloatValue, scale);
    float height = GetRenownRobotLabelHeight(scale, ducked, g_CvarRobotLabelsGap.FloatValue, size, lines);
    if (FloatAbs(size - g_RobotLabelSize[slot]) >= RENOWN_ROBOT_LABELS_MOVE)
    {
        g_RobotLabelSize[slot] = size;
        SetVariantFloat(size);
        AcceptEntityInput(entity, "SetTextSize");
    }
    if (FloatAbs(height - g_RobotLabelHeight[slot]) >= RENOWN_ROBOT_LABELS_MOVE)
    {
        g_RobotLabelHeight[slot] = height;
        // With a parent, the place is counted from the robot's feet.
        float place[3];
        place[2] = height;
        TeleportEntity(entity, place, NULL_VECTOR, NULL_VECTOR);
    }
}

// The robot died, left, or is another robot now (charge_look.inc).
void RemoveRenownRobotLabel(int client)
{
    int slot = FindRenownRobotLabelSlot(client);
    if (slot != -1)
    {
        FreeRenownRobotLabelSlot(slot);
    }
    g_RobotLabelShown[client] = false;
    g_RobotLabelSkipped[client] = false;
}

public Action Timer_RenownRobotLabels(Handle timer)
{
    if (!g_CvarRobotLabels.BoolValue)
    {
        CloseRenownRobotLabelsWave();
        KillRenownRobotLabels(false);
        return Plugin_Continue;
    }
    TrackRenownRobotLabelsWave();
    for (int client = 1; client <= MaxClients; client++)
    {
        UpdateRenownRobotLabel(client);
    }
    if (!g_RobotLabelsWaveOpen)
    {
        KillRenownRobotLabels(true);
        return Plugin_Continue;
    }
    if (g_RobotLabelsTicks++ % RENOWN_ROBOT_LABELS_COUNT_TICKS == 0)
    {
        NoteRenownRobotLabelEdicts(CountRenownEdicts());
    }
    return Plugin_Continue;
}
