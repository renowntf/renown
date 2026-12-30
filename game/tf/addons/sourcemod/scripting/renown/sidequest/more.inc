#if defined _RENOWN_SQ_MORE_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_MORE_INCLUDED

// The second batch of side quests (renowntf/renown#281), run by director.inc
// as the first six are:
//
//   kinds_places.inc   defuse, nest, line
//   kinds_things.inc   tank, supply, gold, magnet
//   kinds_robots.inc   sniper, giant, buster
//   kinds_team.inc     medic, crits, noshop, laststand
//
// This file starts, ticks and stops them. SqMoreStop takes away everything
// they made, whatever the reason they ended for.

// Annotation blocks 6 and 7 (adapter.inc) and the robots' marker of a kind.
#define SQ_MORE_ANNOTATION (SQ_ANNOTATION_BASE + 6 * (MAXPLAYERS + 1))
#define SQ_MORE_ANNOTATION_SECOND (SQ_ANNOTATION_BASE + 7 * (MAXPLAYERS + 1))
#define SQ_MORE_MARKER_SLOT 5

// How often crossings, pickups, purchases and the Tank's way are looked at.
#define SQ_WATCH 0.1

#define SQ_SOUND_TANK_BLAST "mvm/mvm_tank_explode.wav"
#define SQ_SOUND_BOMB_WARNING "mvm/mvm_bomb_warning.wav"
#define SQ_SOUND_BOMB_BLAST "mvm/mvm_bomb_explode.wav"
#define SQ_SOUND_DELIVER "mvm/mvm_tele_deliver.wav"
#define SQ_SOUND_PICKUP "mvm/mvm_money_pickup.wav"
#define SQ_SOUND_BUSTER_FUSE "mvm/sentrybuster/mvm_sentrybuster_spin.wav"
#define SQ_SOUND_BUSTER_BLAST "mvm/sentrybuster/mvm_sentrybuster_explode.wav"

// When the running kind of this file started.
float g_SqStartedAt;

#include "renown/sidequest/things.inc"
#include "renown/sidequest/friend.inc"
#include "renown/sidequest/kinds_places.inc"
#include "renown/sidequest/kinds_things.inc"
#include "renown/sidequest/kinds_robots.inc"
#include "renown/sidequest/kinds_team.inc"

char g_SqMoreModels[][] = {
    SQ_BOMB_MODEL, SQ_NEST_MODEL, SQ_TANK_MODEL, SQ_TANK_TRACK_LEFT, SQ_TANK_TRACK_RIGHT,
    SQ_CACHE_MODEL, SQ_CASE_MODEL, SQ_GOLD_MODEL, SQ_CASH_MODEL, SQ_BUSTER_MODEL, SQ_GRAVE_MODEL
};
char g_SqMoreSounds[][] = {
    SQ_SOUND_TANK_BLAST, SQ_SOUND_BOMB_WARNING, SQ_SOUND_BOMB_BLAST, SQ_SOUND_DELIVER,
    SQ_SOUND_PICKUP, SQ_SOUND_BUSTER_FUSE, SQ_SOUND_BUSTER_BLAST
};

void InitSqMore()
{
    CreateTimer(SQ_WATCH, Timer_SqWatch, _, TIMER_REPEAT);
}

void CreateSqMoreConVars()
{
    CreateSqPlaceConVars();
    CreateSqThingConVars();
    CreateSqRobotConVars();
    CreateSqTeamConVars();
}

// The map took every entity with it, so there is nothing to remove.
void SqMoreMapStart()
{
    for (int index = 0; index < sizeof(g_SqMoreModels); index++)
    {
        PrecacheModel(g_SqMoreModels[index], true);
    }
    for (int index = 0; index < sizeof(g_SqMoreSounds); index++)
    {
        PrecacheSound(g_SqMoreSounds[index], true);
    }
    SqForgetThings();
    SqForgetPickups();
    SqForgetRobots();
    SqForgetTeam();
    g_SqFriendUserId = 0;
}

// Whether the map and the robots on it can host kind right now.
bool SqMoreFeasible(int kind)
{
    switch (kind)
    {
        case SQ_KIND_SNIPER: return SqFindRobotOfClass(TFClass_Sniper) != 0;
        case SQ_KIND_MEDIC: return SqHasBotRoom();
        case SQ_KIND_GIANT: return SqFindBounty() != 0 || SqFindOrdinaryRobot() != 0;
        case SQ_KIND_BUSTER: return SqHasBotRoom() && SqFindOrdinaryRobot() != 0;
        case SQ_KIND_NOSHOP: return SqHasUpgradeStation();
        case SQ_KIND_LASTSTAND: return SqRandomMerc() != 0;
    }
    return true;
}

// Sets kind up and writes its goal line. When it cannot start, nothing of it
// stays.
bool SqStartMore(int kind, char[] goal, int maxlen)
{
    SqMoreStop();
    if (!SqHasEntityRoom() || !SqMoreFeasible(kind))
    {
        return false;
    }
    g_SqStartedAt = GetGameTime();
    g_SqGoal = 0;
    g_SqDone = 0;
    g_SqProgress = 0.0;
    bool started = false;
    switch (kind)
    {
        case SQ_KIND_DEFUSE: started = SqStartDefuse(goal, maxlen);
        case SQ_KIND_NEST: started = SqStartNest(goal, maxlen);
        case SQ_KIND_TANK: started = SqStartTank(goal, maxlen);
        case SQ_KIND_SNIPER: started = SqStartSniper(goal, maxlen);
        case SQ_KIND_MEDIC: started = SqStartMedic(goal, maxlen);
        case SQ_KIND_SUPPLY: started = SqStartSupply(goal, maxlen);
        case SQ_KIND_GOLD: started = SqStartGold(goal, maxlen);
        case SQ_KIND_LINE: started = SqStartLine(goal, maxlen);
        case SQ_KIND_GIANT: started = SqStartGiant(goal, maxlen);
        case SQ_KIND_MAGNET: started = SqStartMagnet(goal, maxlen);
        case SQ_KIND_BUSTER: started = SqStartBuster(goal, maxlen);
        case SQ_KIND_CRITS: started = SqStartCrits(goal, maxlen);
        case SQ_KIND_NOSHOP: started = SqStartNoShop(goal, maxlen);
        case SQ_KIND_LASTSTAND: started = SqStartLastStand(goal, maxlen);
    }
    if (!started)
    {
        SqZoneClose();
        SqMoreStop();
    }
    return started;
}

// One tick: 1 done, -1 failed (SqSetFail says why), 0 going on.
int SqTickMore(int kind, bool timeUp)
{
    switch (kind)
    {
        case SQ_KIND_DEFUSE: return SqTickDefuse(timeUp);
        case SQ_KIND_NEST: return SqTickNest(timeUp);
        case SQ_KIND_TANK: return SqTickTank(timeUp);
        case SQ_KIND_SNIPER: return SqTickSniper(timeUp);
        case SQ_KIND_MEDIC: return SqTickMedic(timeUp);
        case SQ_KIND_SUPPLY: return SqTickSupply(timeUp);
        case SQ_KIND_GOLD: return SqTickGold(timeUp);
        case SQ_KIND_LINE: return SqTickLine(timeUp);
        case SQ_KIND_GIANT: return SqTickGiant(timeUp);
        case SQ_KIND_MAGNET: return SqTickMagnet(timeUp);
        case SQ_KIND_BUSTER: return SqTickBuster(timeUp);
        case SQ_KIND_CRITS: return SqTickCrits(timeUp);
        case SQ_KIND_NOSHOP: return SqTickNoShop(timeUp);
        case SQ_KIND_LASTSTAND: return SqTickLastStand(timeUp);
    }
    return -1;
}

// What half a second is too slow for.
public Action Timer_SqWatch(Handle timer)
{
    switch (g_SqKind)
    {
        case SQ_KIND_TANK: SqMoveTarget();
        case SQ_KIND_LINE: SqWatchLine();
        case SQ_KIND_SUPPLY: SqWatchCase();
        case SQ_KIND_GOLD, SQ_KIND_MAGNET: SqWatchPickups();
        case SQ_KIND_NOSHOP: SqWatchPurchases();
    }
    return Plugin_Continue;
}

// Every death, also while no side quest runs: a robot made a giant or a
// Sentry Buster is an ordinary one again in its next life.
void OnSqMoreDeath(int victim, int attacker)
{
    SqRobotDown(victim);
    if (g_SqKind < SQ_KIND_MORE)
    {
        return;
    }
    bool byMercs = SqMercKilledRobot(victim, attacker);
    SqFoeDeath(victim, byMercs);
    SqMarkedDeath(victim);
    if (!byMercs)
    {
        return;
    }
    switch (g_SqKind)
    {
        case SQ_KIND_MAGNET: SqDropMarkedCash(victim);
        case SQ_KIND_CRITS, SQ_KIND_NOSHOP, SQ_KIND_LASTSTAND: g_SqDone++;
    }
}

// Takes away everything a kind of this file made. Safe to call at any time.
void SqMoreStop()
{
    SqForgetPickups();
    SqRemoveThings();
    SqReleaseRobots();
    SqReleaseTeam();
    SqFriendLeave();
    SqHideMarker(SQ_MORE_ANNOTATION);
    SqHideMarker(SQ_MORE_ANNOTATION_SECOND);
    SqReleaseRobotMarker(SQ_MORE_MARKER_SLOT);
}
