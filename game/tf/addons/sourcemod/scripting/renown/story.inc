#if defined _RENOWN_STORY_INCLUDED
    #endinput
#endif
#define _RENOWN_STORY_INCLUDED

// Story mode, a prototype (issue 235): one NPC on one map with one short
// story for the whole squad. Talk to the Engineer, get his ammo crate, take
// it back. Off by default (renown_story), started by an admin only
// (sm_renown_story). It pays nothing and saves nothing.
//
// Talking is the MEDIC call next to the NPC: E is that call in TF2, as for
// the robot heads (heads_reach.inc).

#include "renown/story_rules.inc"
#include "renown/story_npc.inc"

#define RENOWN_STORY_MAP "mvm_decoy"
#define RENOWN_STORY_TICK 0.5
#define RENOWN_STORY_TALK_REACH 150.0
#define RENOWN_STORY_CRATE_REACH 80.0
#define RENOWN_STORY_HEIGHT 100.0

ConVar g_CvarStory;
RenownStoryStep g_StoryStep = RenownStory_Off;
Handle g_StoryTimer;

void InitRenownStory()
{
    g_CvarStory = CreateConVar("renown_story", "0", "Story mode prototype: 1 lets an admin start the story on mvm_decoy with sm_renown_story start", _, true, 0.0, true, 1.0);
    RegAdminCmd("sm_renown_story", Command_RenownStory, ADMFLAG_GENERIC, "Story mode prototype: start or stop the story; alone, tell where it is");
    AddCommandListener(OnRenownStoryVoiceMenu, "voicemenu");
    HookEventEx("teamplay_round_win", Event_RenownStoryRoundEnd, EventHookMode_PostNoCopy);
    HookEventEx("teamplay_round_start", Event_RenownStoryRoundEnd, EventHookMode_PostNoCopy);
    HookEventEx("mvm_wave_failed", Event_RenownStoryRoundEnd, EventHookMode_PostNoCopy);
    HookEventEx("mvm_mission_complete", Event_RenownStoryRoundEnd, EventHookMode_PostNoCopy);
}

void RenownStoryMapStart()
{
    g_StoryStep = RenownStory_Off;
    ForgetRenownStoryProps();
    if (IsRenownStoryMap())
    {
        PrecacheRenownStoryProps();
    }
}

bool IsRenownStoryMap()
{
    return StrEqual(g_CurrentMap, RENOWN_STORY_MAP, false);
}

// ---- Start and stop -------------------------------------------------------------

public Action Command_RenownStory(int client, int args)
{
    char order[16];
    if (args > 0)
    {
        GetCmdArg(1, order, sizeof(order));
    }
    if (StrEqual(order, "start", false))
    {
        StartRenownStory(client);
    }
    else if (StrEqual(order, "stop", false))
    {
        bool running = g_StoryStep != RenownStory_Off;
        StopRenownStory("an admin stopped it");
        if (running)
        {
            LogAction(client, -1, "\"%L\" stopped the story", client);
        }
        RenownReply(client, running ? "Story stopped" : "No story is running");
    }
    else
    {
        RenownReply(client, "Story step {value}%d{reset} of 3", view_as<int>(g_StoryStep));
        RenownReply(client, "Usage: sm_renown_story <start|stop>");
    }
    return Plugin_Handled;
}

void StartRenownStory(int client)
{
    int merc = FindRenownStoryMerc(client);
    switch (GetRenownStoryRefusal(g_CvarStory.BoolValue, IsRenownStoryMap(), g_StoryStep != RenownStory_Off, merc != 0))
    {
        case RenownStoryRefusal_Disabled:
        {
            RenownReply(client, "{error}Story mode is off (renown_story 0)");
            return;
        }
        case RenownStoryRefusal_Map:
        {
            RenownReply(client, "{error}The story plays on %s only", RENOWN_STORY_MAP);
            return;
        }
        case RenownStoryRefusal_Running:
        {
            RenownReply(client, "{error}The story is already running");
            return;
        }
        case RenownStoryRefusal_NoMerc:
        {
            RenownReply(client, "{error}The story needs a living merc");
            return;
        }
    }
    if (!PlaceRenownStoryNpc(merc))
    {
        RemoveRenownStoryProps();
        LogMessage("Renown story: no place for the NPC or his crate on %s", g_CurrentMap);
        RenownReply(client, "{error}No open place for the Engineer, try again");
        return;
    }
    SetRenownStoryStep(RenownStory_Talk, merc);
    LogAction(client, -1, "\"%L\" started the story", client);
    // Kept over a stop: the timer ends itself (Timer_RenownStory).
    if (g_StoryTimer == null)
    {
        g_StoryTimer = CreateTimer(RENOWN_STORY_TICK, Timer_RenownStory, _, TIMER_REPEAT);
    }
    ShowRenownStoryMarker(false);
    PlayRenownStorySound(RENOWN_SOUND_DROP_BEEP);
    RenownChatTeam(SqMercTeam(), "An Engineer needs a hand. Call {value}MEDIC{reset} next to him");
    LogMessage("Renown story: started; NPC at %.0f %.0f %.0f, crate at %.0f %.0f %.0f",
        g_StoryNpcOrigin[0], g_StoryNpcOrigin[1], g_StoryNpcOrigin[2], g_StoryCrateOrigin[0], g_StoryCrateOrigin[1], g_StoryCrateOrigin[2]);
}

// Every end of the story comes here; safe when none is running.
void StopRenownStory(const char[] reason)
{
    if (g_StoryStep == RenownStory_Off)
    {
        return;
    }
    LogMessage("Renown story: over at step %d, %s", view_as<int>(g_StoryStep), reason);
    RenownTrace("story_over", "step=%d reason=%s", view_as<int>(g_StoryStep), reason);
    g_StoryStep = RenownStory_Off;
    RemoveRenownStoryProps();
}

public void Event_RenownStoryRoundEnd(Event event, const char[] name, bool dontBroadcast)
{
    StopRenownStory("the round ended");
}

// The admin when they play, else the first living merc; 0 for none.
int FindRenownStoryMerc(int prefer)
{
    if (SqIsLivingMerc(prefer))
    {
        return prefer;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (SqIsLivingMerc(client))
        {
            return client;
        }
    }
    return 0;
}

// ---- The three steps ------------------------------------------------------------

void SetRenownStoryStep(RenownStoryStep step, int client)
{
    g_StoryStep = step;
    LogMessage("Renown story: step %d by client %d", view_as<int>(step), client);
    RenownTrace("story_step", "step=%d client=%d", view_as<int>(step), client);
}

public Action OnRenownStoryVoiceMenu(int client, const char[] command, int args)
{
    if (g_StoryStep == RenownStory_Off || args < 2 || !SqIsLivingMerc(client))
    {
        return Plugin_Continue;
    }
    char menu[8], item[8];
    GetCmdArg(1, menu, sizeof(menu));
    GetCmdArg(2, item, sizeof(item));
    // 0 0 is the MEDIC call.
    if (!StrEqual(menu, "0") || !StrEqual(item, "0") || !IsRenownStoryMercAt(client, g_StoryNpcOrigin, RENOWN_STORY_TALK_REACH))
    {
        return Plugin_Continue;
    }
    TalkToRenownStoryNpc(client);
    // Not Plugin_Stop: the idle kick (afk_kick.inc) still hears the merc.
    return Plugin_Handled;
}

void TalkToRenownStoryNpc(int client)
{
    TurnRenownStoryNpc(client);
    RenownStoryStep next = NextRenownStoryStep(g_StoryStep, RenownStoryAct_Call);
    if (next == g_StoryStep)
    {
        RenownChat(client, "{value}Engineer{reset}: My ammo crate is still out there");
        return;
    }
    if (next == RenownStory_Fetch)
    {
        if (!PlaceRenownStoryCrate())
        {
            StopRenownStory("the crate could not be made");
            return;
        }
        SetRenownStoryStep(next, client);
        ShowRenownStoryMarker(true);
        PlayRenownStorySound(RENOWN_SOUND_DROP_BEEP);
        RenownChatTeam(SqMercTeam(), "{value}Engineer{reset}: Those robots took my ammo crate");
        RenownChatTeam(SqMercTeam(), "{value}Engineer{reset}: Bring it back to me, would you");
        return;
    }
    SetRenownStoryStep(next, client);
    PlayRenownStorySound(RENOWN_SOUND_CONTRACT_COMPLETE);
    RenownChatTeam(SqMercTeam(), "{value}Engineer{reset}: Much obliged, that is the one");
    RenownChatTeam(SqMercTeam(), "Story complete. It is a test and pays nothing");
    StopRenownStory("the squad finished it");
}

public Action Timer_RenownStory(Handle timer)
{
    if (g_StoryStep != RenownStory_Off)
    {
        TickRenownStory();
    }
    if (g_StoryStep == RenownStory_Off)
    {
        g_StoryTimer = null;
        return Plugin_Stop;
    }
    return Plugin_Continue;
}

void TickRenownStory()
{
    if (!g_CvarStory.BoolValue)
    {
        StopRenownStory("renown_story is 0");
        return;
    }
    if (!HasRenownStoryProps(g_StoryStep == RenownStory_Fetch))
    {
        StopRenownStory("its NPC or crate is gone");
        return;
    }
    if (g_StoryStep == RenownStory_Fetch)
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            if (SqIsLivingMerc(client) && IsRenownStoryMercAt(client, g_StoryCrateOrigin, RENOWN_STORY_CRATE_REACH))
            {
                TakeRenownStoryCrate();
                SetRenownStoryStep(NextRenownStoryStep(g_StoryStep, RenownStoryAct_Crate), client);
                PlayRenownStorySound(RENOWN_SOUND_TOKEN_PICKUP);
                RenownChatTeam(SqMercTeam(), "{value}%N{reset} has the crate. Bring it to him", client);
                break;
            }
        }
    }
    ShowRenownStoryMarker(g_StoryStep == RenownStory_Fetch);
}

bool IsRenownStoryMercAt(int client, const float target[3], float reach)
{
    float origin[3];
    GetClientAbsOrigin(client, origin);
    return IsRenownStoryNear(origin, target, reach, RENOWN_STORY_HEIGHT);
}

void PlayRenownStorySound(const char[] sound)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == SqMercTeam())
        {
            RenownPlayClientSound(client, sound);
        }
    }
}

#if defined RENOWN_TESTS
#include "renown/story_tests.inc"
#endif
