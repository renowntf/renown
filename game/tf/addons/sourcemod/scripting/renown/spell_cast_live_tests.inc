#if defined _RENOWN_SPELL_CAST_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELL_CAST_LIVE_TESTS_INCLUDED

// The second half of sm_renown_test_spells (spell_live_tests.inc): spells as
// a run plays them, on the map's own ground, with Renown's own one-second
// timer and TF2's own spell book. A TFBot (C) joins the mercs and casts; the
// stand-in merc B stands right beside the stand-in robot, so a blast that
// reaches the robot reaches B too.
//
// - Spell Drops: the first two books turn up by themselves, never more than
//   four, all inside the map; a robot walks over one and leaves it, C takes
//   it, and leaves the next one for B while its own is uncast.
// - All eight spells are cast for real: each uses its one charge, does its
//   work (hurts the robot, heals, hides, moves C, raises skeletons on C's
//   team), and takes no health from C or B.
// - Wild Magic: the book fills itself, and a cast rolls another spell after
//   its wait. When it ends, the books and the random spell are gone.
// - The equipped spell: one cast, no second one, and its charge comes back.

#if defined RENOWN_TESTS

#define RENOWN_SPELL_CAST_MERC "Renown Test Merc Spells C"
#define RENOWN_SPELL_CAST_ROBOT_HEALTH 5000
#define RENOWN_SPELL_CAST_MERC_HEALTH 180
// How long a cast may take to leave the book, and how long its work is watched.
#define RENOWN_SPELL_CAST_WAIT 3.0
#define RENOWN_SPELL_CAST_WATCH 4.0

enum RenownSpellCastStep
{
    SpellCastStep_Join,
    SpellCastStep_Books,
    SpellCastStep_RobotTouch,
    SpellCastStep_MercTouch,
    SpellCastStep_SecondTouch,
    SpellCastStep_Ready,
    SpellCastStep_Cast,
    SpellCastStep_Watch,
    SpellCastStep_WildRoll,
    SpellCastStep_WildCast,
    SpellCastStep_WildReroll,
    SpellCastStep_WildOver,
    SpellCastStep_OwnCast,
    SpellCastStep_OwnEmpty,
    SpellCastStep_OwnRefill,
    SpellCastStep_Done,
};

RenownSpellCastStep g_RenownSpellCastStep;
float g_RenownSpellCastStepAt;
int g_RenownSpellCastMerc;
int g_RenownSpellCastSpell;
int g_RenownSpellCastBook = INVALID_ENT_REFERENCE;
bool g_RenownSpellCastPress;
float g_RenownSpellCastAngles[3];
float g_RenownSpellCastSpotC[3];
float g_RenownSpellCastSpotB[3];
float g_RenownSpellCastSpotRobot[3];
float g_RenownSpellCastEmptyAt;
int g_RenownSpellCastLowC;
int g_RenownSpellCastLowB;
int g_RenownSpellCastLowRobot;
bool g_RenownSpellCastHealed;
bool g_RenownSpellCastHidden;
int g_RenownSpellCastSkeletons;
int g_RenownSpellCastWrongSkeletons;
int g_RenownSpellCastWild;
RenownMode g_RenownSpellCastMode;
int g_RenownSpellCastBits;
int g_RenownSpellCastHurtLines;

void StartRenownSpellCasts()
{
    g_RenownSpellCastMode = g_Mode;
    g_RenownSpellCastBits = g_RenownModifierBits;
    g_RenownSpellCastPress = false;
    g_RenownSpellCastMerc = 0;
    g_Mode = Mode_Expedition;
    g_RenownModifierBits = 1 << view_as<int>(Modifier_SpellDrops);
    ClearRenownSpellDrops();
    g_RenownSpellCastHurtLines = 0;
    HookEvent("player_hurt", OnRenownSpellCastHurt);
    ServerCommand("tf_bot_add 1 soldier %s easy noquota \"%s\"", RenownMercTeam() == view_as<int>(TFTeam_Blue) ? "blue" : "red", RENOWN_SPELL_CAST_MERC);
    SetRenownSpellCastStep(SpellCastStep_Join);
    CreateTimer(0.1, Timer_RenownSpellCasts, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

void SetRenownSpellCastStep(RenownSpellCastStep step)
{
    g_RenownSpellCastStep = step;
    g_RenownSpellCastStepAt = GetGameTime();
}

int FindRenownSpellCastMerc()
{
    char name[MAX_NAME_LENGTH];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsFakeClient(client))
        {
            GetClientName(client, name, sizeof(name));
            if (StrEqual(name, RENOWN_SPELL_CAST_MERC))
            {
                return client;
            }
        }
    }
    return 0;
}

// The caster's own user command (escort_steer.inc's OnPlayerRunCmd): it
// stands still and looks where the test aims; while a cast is asked for it
// takes out the book and fires it.
bool DriveRenownSpellCaster(int client, int &buttons, int &impulse, float vel[3], float angles[3], int &weapon)
{
    if (g_RenownSpellCastMerc == 0 || client != GetClientOfUserId(g_RenownSpellCastMerc))
    {
        return false;
    }
    buttons = 0;
    impulse = 0;
    weapon = 0;
    for (int axis = 0; axis < 3; axis++)
    {
        vel[axis] = 0.0;
        angles[axis] = g_RenownSpellCastAngles[axis];
    }
    int book = g_RenownSpellCastPress ? FindRenownSpellBook(client) : -1;
    if (book != -1 && GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon") != book)
    {
        weapon = book;
    }
    else if (book != -1)
    {
        buttons = IN_ATTACK;
    }
    return true;
}

// The bot's own mind takes its rocket launcher out again every moment, so
// the book never got to fire after the first cast. While a cast is asked
// for, the book stays out until its charge is spent.
public Action OnRenownSpellCastSwitch(int client, int weapon)
{
    int book = g_RenownSpellCastPress ? FindRenownSpellBook(client) : -1;
    if (book == -1 || weapon == book || GetRenownSpellCastCharges(client) <= 0)
    {
        return Plugin_Continue;
    }
    return Plugin_Handled;
}

// The run's own robots stay out of the casts: only the stand-in robot is
// there to be hit, and nobody else hurts C or B.
void ClearRenownSpellCastRobots(int robot)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (client != robot && IsClientInGame(client) && IsPlayerAlive(client) && GetClientTeam(client) > 1 && GetClientTeam(client) != RenownMercTeam())
        {
            ForcePlayerSuicide(client);
        }
    }
}

#include "renown/spell_cast_live_stage.inc"

// The first books came by themselves; then more come, up to the most a map holds.
void CheckRenownSpellBooksOnMap()
{
    NoteRenownSpellLive("Spell Drops: the first two books turn up by themselves", CountRenownSpellDrops() == RENOWN_SPELL_DROP_FIRST);
    for (int tick = 0; tick < 12; tick++)
    {
        g_RenownSpellDropAt = GetGameTime();
        TickRenownSpellDrops(GetGameTime());
    }
    NoteRenownSpellLive("Spell Drops: more come, up to four", CountRenownSpellDrops() == RENOWN_SPELL_DROP_MAX);
    bool inside = true;
    for (int record = 0; record < g_RenownSpellDrops.Length; record++)
    {
        float origin[3];
        GetEntPropVector(EntRefToEntIndex(g_RenownSpellDrops.Get(record, 0)), Prop_Data, "m_vecAbsOrigin", origin);
        inside = inside && !TR_PointOutsideWorld(origin);
    }
    NoteRenownSpellLive("Spell Drops: every book is inside the map", inside);
}

// Puts someone on the first book still on the map.
bool WalkRenownSpellCastOnBook(int client)
{
    if (CountRenownSpellDrops() == 0)
    {
        return false;
    }
    g_RenownSpellCastBook = g_RenownSpellDrops.Get(0, 0);
    float origin[3];
    GetEntPropVector(EntRefToEntIndex(g_RenownSpellCastBook), Prop_Data, "m_vecAbsOrigin", origin);
    origin[2] -= 30.0;
    PlaceRenownSpellCast(client, origin);
    return true;
}

bool IsRenownSpellCastBookThere()
{
    return EntRefToEntIndex(g_RenownSpellCastBook) != INVALID_ENT_REFERENCE;
}

public Action Timer_RenownSpellCasts(Handle timer)
{
    int b = GetClientOfUserId(g_RenownSpellLiveB);
    int robot = GetClientOfUserId(g_RenownSpellLiveRobot);
    float now = GetGameTime();
    float spent = now - g_RenownSpellCastStepAt;
    if (g_RenownSpellCastStep == SpellCastStep_Join)
    {
        int joined = FindRenownSpellCastMerc();
        bool ready = joined > 0 && IsPlayerAlive(joined) && FindRenownSpellBook(joined) != -1;
        if (!ready && spent < 8.0)
        {
            return Plugin_Continue;
        }
        NoteRenownSpellLive("a TFBot Soldier joined the mercs with a spell book", ready);
        bool arena = ready && FindRenownSpellCastArena();
        NoteRenownSpellLive("the map has open ground to cast on", arena);
        if (!arena)
        {
            return EndRenownSpellCasts();
        }
        g_RenownSpellCastMerc = GetClientUserId(joined);
        SDKHook(joined, SDKHook_WeaponSwitch, OnRenownSpellCastSwitch);
        // A bot's slot can keep the spells of the bot before it: C starts
        // with none, as the Wild Magic end expects.
        SetClientCookie(joined, g_CookieEquippedSpell, "");
        for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
        {
            SetCookieInt(joined, g_CookieSpellTokens[spell], 0);
            SetCookieInt(joined, g_CookieSpellShopOwned[spell], 0);
        }
        PlaceRenownSpellCast(joined, g_RenownSpellCastSpotC);
        SetRenownSpellCastStep(SpellCastStep_Books);
        return Plugin_Continue;
    }
    int c = GetClientOfUserId(g_RenownSpellCastMerc);
    ClearRenownSpellCastRobots(robot);
    if (c == 0 || b == 0 || robot == 0 || !IsPlayerAlive(c) || !IsPlayerAlive(b) || !IsPlayerAlive(robot))
    {
        PrintToServer("%s spells live: at step %d, C %s, B %s, the robot %s", RENOWN_TEST_TAG, g_RenownSpellCastStep,
            c > 0 && IsPlayerAlive(c) ? "alive" : "gone", b > 0 && IsPlayerAlive(b) ? "alive" : "gone", robot > 0 && IsPlayerAlive(robot) ? "alive" : "gone");
        NoteRenownSpellLive("everyone stayed alive for the casts", false);
        return EndRenownSpellCasts();
    }
    int charges = GetRenownSpellCastCharges(c);
    switch (g_RenownSpellCastStep)
    {
        case SpellCastStep_Books:
        {
            if (spent < 2.5)
            {
                return Plugin_Continue;
            }
            CheckRenownSpellBooksOnMap();
            WalkRenownSpellCastOnBook(robot);
            SetRenownSpellCastStep(SpellCastStep_RobotTouch);
        }
        case SpellCastStep_RobotTouch:
        {
            if (spent < 0.5)
            {
                return Plugin_Continue;
            }
            NoteRenownSpellLive("Spell Drops: a robot on a book leaves it there", IsRenownSpellCastBookThere());
            PlaceRenownSpellCast(robot, g_RenownSpellCastSpotRobot);
            WalkRenownSpellCastOnBook(c);
            SetRenownSpellCastStep(SpellCastStep_MercTouch);
        }
        case SpellCastStep_MercTouch:
        {
            if (IsRenownSpellCastBookThere() && spent < 1.5)
            {
                return Plugin_Continue;
            }
            NoteRenownSpellLive("Spell Drops: a merc walking over a book takes it", !IsRenownSpellCastBookThere() && g_RenownSpellSource[c] == SpellSource_Drop && charges == 1);
            WalkRenownSpellCastOnBook(c);
            SetRenownSpellCastStep(SpellCastStep_SecondTouch);
        }
        case SpellCastStep_SecondTouch:
        {
            if (spent < 0.5)
            {
                return Plugin_Continue;
            }
            NoteRenownSpellLive("Spell Drops: with a found spell uncast, the next book stays", IsRenownSpellCastBookThere() && charges == 1);
            PlaceRenownSpellCast(c, g_RenownSpellCastSpotC);
            bool taken = TakeRenownSpellDrop(EntRefToEntIndex(g_RenownSpellCastBook), b);
            NoteRenownSpellLive("Spell Drops: and a teammate can take it", taken && g_RenownSpellSource[b] == SpellSource_Drop);
            g_RenownSpellCastSpell = 0;
            SetRenownSpellCastStep(SpellCastStep_Ready);
        }
        case SpellCastStep_Ready:
        {
            // A moment between casts: TF2's book has a short wait of its own.
            if (spent < 1.0)
            {
                return Plugin_Continue;
            }
            ReadyRenownSpellCast(c, b, robot, g_RenownSpellCastSpell);
            PressRenownSpellCast(true);
            SetRenownSpellCastStep(SpellCastStep_Cast);
        }
        case SpellCastStep_Cast:
        {
            SampleRenownSpellCast(c, b, robot);
            if (charges > 0 && spent < RENOWN_SPELL_CAST_WAIT)
            {
                return Plugin_Continue;
            }
            if (charges != 0)
            {
                PrintRenownSpellCastBook(c, g_RenownSpellLabels[g_RenownSpellCastSpell]);
            }
            PressRenownSpellCast(false);
            NoteRenownSpellCast(g_RenownSpellLabels[g_RenownSpellCastSpell], "is cast with its one charge", charges == 0);
            SetRenownSpellCastStep(SpellCastStep_Watch);
        }
        case SpellCastStep_Watch:
        {
            SampleRenownSpellCast(c, b, robot);
            if (spent < RENOWN_SPELL_CAST_WATCH)
            {
                return Plugin_Continue;
            }
            JudgeRenownSpellCast(c);
            g_RenownSpellCastSpell++;
            if (g_RenownSpellCastSpell < RENOWN_MAX_SPELLS)
            {
                SetRenownSpellCastStep(SpellCastStep_Ready);
                return Plugin_Continue;
            }
            g_RenownModifierBits = 1 << view_as<int>(Modifier_WildMagic);
            SetRenownSpellCastStep(SpellCastStep_WildRoll);
        }
        default:
        {
            return StepRenownSpellCastBook(c, b, robot, charges, spent);
        }
    }
    return Plugin_Continue;
}

// Wild Magic and then the equipped spell, on Renown's own timer.
Action StepRenownSpellCastBook(int c, int b, int robot, int charges, float spent)
{
    float now = GetGameTime();
    switch (g_RenownSpellCastStep)
    {
        case SpellCastStep_WildRoll:
        {
            if (spent < 2.0)
            {
                return Plugin_Continue;
            }
            NoteRenownSpellLive("Spell Drops over: its books leave the map", CountRenownSpellDrops() == 0 && FindEntityByClassname(-1, "tf_spell_pickup") == -1);
            g_RenownSpellCastWild = g_RenownSpellHeld[c];
            NoteRenownSpellLive("Wild Magic: the book fills itself", g_RenownSpellSource[c] == SpellSource_WildMagic && g_RenownSpellCastWild != -1 && charges == 1);
            ReadyRenownSpellCast(c, b, robot, -1);
            PressRenownSpellCast(true);
            SetRenownSpellCastStep(SpellCastStep_WildCast);
        }
        case SpellCastStep_WildCast:
        {
            if (charges > 0 && spent < RENOWN_SPELL_CAST_WAIT)
            {
                return Plugin_Continue;
            }
            if (charges != 0)
            {
                PrintRenownSpellCastBook(c, "Wild Magic");
            }
            PressRenownSpellCast(false);
            NoteRenownSpellLive("Wild Magic: the random spell is cast", charges == 0);
            g_RenownSpellCastEmptyAt = now;
            SetRenownSpellCastStep(SpellCastStep_WildReroll);
        }
        case SpellCastStep_WildReroll:
        {
            if (charges == 0 && spent < RENOWN_WILD_MAGIC_REROLL + 3.0)
            {
                return Plugin_Continue;
            }
            NoteRenownSpellLive("Wild Magic: a cast rolls another spell", charges == 1 && g_RenownSpellHeld[c] != g_RenownSpellCastWild && g_RenownSpellHeld[c] != -1);
            NoteRenownSpellLive("Wild Magic: not before its wait", now - g_RenownSpellCastEmptyAt > RENOWN_WILD_MAGIC_REROLL - 0.2);
            g_RenownModifierBits = 0;
            SetRenownSpellCastStep(SpellCastStep_WildOver);
        }
        case SpellCastStep_WildOver:
        {
            // The charge timer runs each second.
            bool over = g_RenownSpellSource[c] == SpellSource_Equipped && charges == 0;
            if (!over && spent < 2.5)
            {
                return Plugin_Continue;
            }
            if (!over)
            {
                PrintToServer("%s spells live: Wild Magic over: source %d, held %d, spawn hold %.1f s", RENOWN_TEST_TAG, g_RenownSpellSource[c], g_RenownSpellHeld[c], g_RenownSpellSpawnHoldUntil[c] - GetGameTime());
                PrintRenownSpellCastBook(c, "Wild Magic over");
            }
            NoteRenownSpellLive("Wild Magic over: a merc with no spell has an empty book", over);
            SetCookieInt(c, g_CookieSpellTokens[0], 1);
            SetClientCookie(c, g_CookieEquippedSpell, g_RenownSpellIds[0]);
            NoteRenownSpellLive("equipped: C owns and equips Fireball", GetEquippedRenownSpell(c) == 0);
            ApplyRenownSpellEquip(c, false);
            NoteRenownSpellLive("equipped: a first spell comes with its charge", GetRenownSpellCastCharges(c) == 1);
            ReadyRenownSpellCast(c, b, robot, -1);
            PressRenownSpellCast(true);
            SetRenownSpellCastStep(SpellCastStep_OwnCast);
        }
        case SpellCastStep_OwnCast:
        {
            if (charges > 0 && spent < RENOWN_SPELL_CAST_WAIT)
            {
                return Plugin_Continue;
            }
            NoteRenownSpellLive("equipped: Fireball is cast", charges == 0);
            // The key stays down: an empty book casts nothing.
            SetRenownSpellCastStep(SpellCastStep_OwnEmpty);
        }
        case SpellCastStep_OwnEmpty:
        {
            SampleRenownSpellCast(c, b, robot);
            if (spent < 2.0)
            {
                return Plugin_Continue;
            }
            PressRenownSpellCast(false);
            float wait = g_RenownSpellRechargeAt[c] - now;
            NoteRenownSpellLive("equipped: the refill runs for its 30 seconds", charges == 0 && wait > RENOWN_SPELL_RECHARGE - 4.0 && wait <= RENOWN_SPELL_RECHARGE);
            g_RenownSpellRechargeAt[c] = now + 1.0;
            SetRenownSpellCastStep(SpellCastStep_OwnRefill);
        }
        case SpellCastStep_OwnRefill:
        {
            if (spent < 2.5)
            {
                return Plugin_Continue;
            }
            NoteRenownSpellLive("equipped: the charge comes back when it is due", charges == 1 && g_RenownSpellRechargeAt[c] <= 0.0);
            return EndRenownSpellCasts();
        }
    }
    return Plugin_Continue;
}

Action EndRenownSpellCasts()
{
    PressRenownSpellCast(false);
    UnhookEvent("player_hurt", OnRenownSpellCastHurt);
    g_RenownSpellCastStep = SpellCastStep_Done;
    int c = FindRenownSpellCastMerc();
    if (c > 0)
    {
        KickClient(c, "Renown test");
    }
    g_RenownSpellCastMerc = 0;
    ClearRenownSpellDrops();
    g_RenownModifierBits = g_RenownSpellCastBits;
    g_Mode = g_RenownSpellCastMode;
    FinishRenownSpellLive();
    return Plugin_Stop;
}

#endif
