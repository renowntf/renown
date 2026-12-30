#if defined _RENOWN_SIDEQUEST_INCLUDED
    #endinput
#endif
#define _RENOWN_SIDEQUEST_INCLUDED

// Side quests: the Civilian (renowntf/renown#188) and Defend the Fort
// (renowntf/renown#185) modes, and the random side objectives of a plain
// Expedition (renowntf/renown#190).
//
//   Civilian      a run objective like Raid and Escort (run_objective.inc).
//                 Three friendly Engineers stand at open spots; the robots
//                 hunt them and the mercs. One Engineer down loses the wave
//                 (it starts again, #239); all of them alive when the clock
//                 runs out wins the mission (sidequest/civilian.inc).
//   Fort          a run objective too: a fort by the hatch, up from the setup
//                 on, that must stand until the clock runs out
//                 (sidequest/fort.inc).
//   Side quests   in a plain Expedition, one at a time, never the same kind
//                 twice in a row, only kinds the map can host: escort the
//                 Courier, protect Engineers, defend a spot, destroy robots
//                 of one class, capture and hold, reach an extraction point,
//                 and the 14 kinds of renowntf/renown#281, such as a bomb to
//                 defuse or a rogue Tank (sidequest/more.inc lists them).
//                 Each has a call-out, a marker, a clock and an XP reward. A
//                 failed one costs only its reward (sidequest/director.inc).
//
// Every setting is a ConVar (renown_civilian_*, renown_fort_*,
// renown_sidequest_*). The
// files under renown/sidequest/ reach Renown only through
// sidequest/adapter.inc, plus Renown's chat, announcement and trace lines,
// so a port (titantf/titan#865) swaps the adapter and keeps the rest.
// sm_renown_sidequest <kind|stop> starts or stops one for an admin, and
// with no argument tells what runs and how the last one ended.

#include "renown/sidequest/adapter.inc"
#include "renown/sidequest/hud.inc"
#include "renown/sidequest/rules.inc"
#include "renown/sidequest/rules_more.inc"
#include "renown/sidequest/zones.inc"
#include "renown/sidequest/engineers.inc"
#include "renown/sidequest/guard.inc"
#include "renown/sidequest/civilian.inc"
#include "renown/sidequest/fort.inc"
#include "renown/sidequest/kinds.inc"
#include "renown/sidequest/more.inc"
#include "renown/sidequest/director.inc"

void InitRenownSideQuests()
{
    CreateSqCivilianConVars();
    CreateSqFortConVars();
    CreateSqDirectorConVars();
    SqHudInit();
    InitSqMore();
    HookEventEx("player_death", Event_SqPlayerDeath, EventHookMode_Post);
    HookEventEx("teamplay_round_win", Event_SqRoundEnd, EventHookMode_Post);
    RegAdminCmd("sm_renown_sidequest", Command_SqForce, ADMFLAG_GENERIC, "Start a side quest now (a kind of renown_sidequest_kinds) or stop the one running");
    CreateTimer(SQ_TICK, Timer_SqTick, _, TIMER_REPEAT);
#if defined RENOWN_TESTS
    InitRenownSideQuestLiveTests();
#endif
}

void RenownSideQuestMapStart()
{
    PrecacheSound(SQ_SOUND_START, true);
    PrecacheSound(SQ_SOUND_SUCCESS, true);
    PrecacheSound(SQ_SOUND_FAIL, true);
    SqAdapterMapStart();
    SqZoneMapStart();
    SqEngineersMapStart();
    SqGuardMapStart();
    SqCivilianMapStart();
    SqFortMapStart();
    SqMoreMapStart();
    SqDirectorMapStart();
}

public Action Timer_SqTick(Handle timer)
{
    g_SqTicks++;
    TickSideQuestCivilian();
    TickSideQuestFort();
    TickSideQuest();
    return Plugin_Continue;
}

public void Event_SqPlayerDeath(Event event, const char[] name, bool dontBroadcast)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    int attacker = GetClientOfUserId(event.GetInt("attacker"));
    if (victim < 1 || victim > MaxClients || !IsClientInGame(victim))
    {
        return;
    }
    // A Dead Ringer feign is no death.
    if (event.GetInt("death_flags") & 32)
    {
        return;
    }
    OnSqFortDeath(victim);
    OnSqDeath(victim, attacker);
}

// The round is over, won or lost: nothing of a side quest stays. A lost
// Civilian wave starts again with its Engineers (run_objective.inc), and the
// next setup brings a new fort.
public void Event_SqRoundEnd(Event event, const char[] name, bool dontBroadcast)
{
    StopSideQuestCivilian();
    StopSideQuestFort();
    CancelSideQuest("the round ended");
}

public Action Command_SqForce(int client, int args)
{
    char id[16];
    GetCmdArg(1, id, sizeof(id));
    if (StrEqual(id, "stop", false))
    {
        CancelSideQuest("an admin stopped it");
        LogAction(client, -1, "\"%L\" stopped the side quest", client);
        RenownReply(client, "Side quest stopped");
        return Plugin_Handled;
    }
    if (args == 0)
    {
        ReplySqStatus(client);
        return Plugin_Handled;
    }
    int kind = SqKindFromId(id);
    if (kind == SQ_KIND_NONE)
    {
        RenownReply(client, "Usage: sm_renown_sidequest <kind|stop>");
        return Plugin_Handled;
    }
    if (g_SqKind != SQ_KIND_NONE || !SqRunLive() || !SqIsPlainExpedition())
    {
        RenownReply(client, "{error}No side quest now{reset}, one runs or no Expedition does");
        return Plugin_Handled;
    }
    if (!StartSideQuest(kind))
    {
        RenownReply(client, "{error}This map cannot host it now{reset}");
        return Plugin_Handled;
    }
    LogAction(client, -1, "\"%L\" started the side quest %s", client, g_SqKindIds[kind]);
    return Plugin_Handled;
}

// What runs now and how the last one ended, for an admin.
void ReplySqStatus(int client)
{
    char outcomes[3][8] = { "failed", "none", "done" };
    int last = g_SqOutcome < 0 ? 0 : (g_SqOutcome > 0 ? 2 : 1);
    int civilian = g_SqCivilianOutcome < 0 ? 0 : (g_SqCivilianOutcome > 0 ? 2 : 1);
    RenownReply(client, "Side quest: %s, last one %s", g_SqKind == SQ_KIND_NONE ? "none" : g_SqKindIds[g_SqKind], outcomes[last]);
    RenownReply(client, "Civilian: %d Engineers up, last one %s", CountSqEngineersStanding(), outcomes[civilian]);
    int fort = g_SqFortOutcome < 0 ? 0 : (g_SqFortOutcome > 0 ? 2 : 1);
    RenownReply(client, "Fort: %s, last one %s", g_SqFortUp ? "up" : "none", outcomes[fort]);
}
