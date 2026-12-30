#if defined _RENOWN_STORY_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_STORY_LIVE_TESTS_INCLUDED

// sm_renown_test_story (test build): one stand-in merc plays the story
// prototype (story.inc, renowntf/renown#235) from its first step to its last.
// The merc is put next to the NPC or the crate and calls MEDIC as a player
// does. It prints "story live: PASS|FAIL <check>" lines and "story live: DONE
// failed=<n>" (tools/plugin-test.ts --live story).

#define RENOWN_STORY_LIVE_MERC "Renown Test Merc Story"
// Seconds a step may take.
#define RENOWN_STORY_LIVE_WAIT 12

int g_StoryLiveMerc;
int g_StoryLiveAct;
int g_StoryLiveWaited;
int g_StoryLiveFailed;

void InitRenownStoryLiveTests()
{
    RegServerCmd("sm_renown_test_story", Command_RenownTestStory, "Test build: play the story prototype with a stand-in merc");
}

void NoteRenownStoryLive(const char[] check, bool passed)
{
    PrintToServer("%s story live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    g_StoryLiveFailed += passed ? 0 : 1;
}

public Action Command_RenownTestStory(int args)
{
    g_StoryLiveAct = 0;
    g_StoryLiveWaited = 0;
    g_StoryLiveFailed = 0;
    g_StoryLiveMerc = 0;
    int merc = CreateFakeClient(RENOWN_STORY_LIVE_MERC);
    if (merc > 0)
    {
        ChangeClientTeam(merc, SqMercTeam());
        TF2_SetPlayerClass(merc, TFClass_Soldier, false, true);
        TF2_RespawnPlayer(merc);
        g_StoryLiveMerc = GetClientUserId(merc);
    }
    CreateTimer(1.0, Timer_RenownStoryLive, 0, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownStoryLive(Handle timer)
{
    int merc = GetClientOfUserId(g_StoryLiveMerc);
    if (merc > 0 && !IsPlayerAlive(merc))
    {
        TF2_RespawnPlayer(merc);
    }
    bool late = ++g_StoryLiveWaited >= RENOWN_STORY_LIVE_WAIT;
    switch (g_StoryLiveAct)
    {
        case 0:
        {
            if (!SqIsLivingMerc(merc) && !late)
            {
                return Plugin_Continue;
            }
            g_CvarStory.BoolValue = false;
            StartRenownStory(0);
            NoteRenownStoryLive("off by its cvar", g_StoryStep == RenownStory_Off);
            g_CvarStory.BoolValue = true;
            // A place on the map is picked at random: a few tries.
            for (int attempt = 0; attempt < 5 && g_StoryStep == RenownStory_Off; attempt++)
            {
                StartRenownStory(0);
            }
            bool started = g_StoryStep == RenownStory_Talk && HasRenownStoryProps(false);
            NoteRenownStoryLive("the Engineer stands on the map", started);
            if (!started)
            {
                return EndRenownStoryLive();
            }
            FakeClientCommand(merc, "voicemenu 0 0");
            NoteRenownStoryLive("a call from far away does nothing", g_StoryStep == RenownStory_Talk);
            MoveRenownStoryLiveMerc(merc, g_StoryNpcOrigin);
        }
        case 1:
        {
            FakeClientCommand(merc, "voicemenu 0 0");
            if (g_StoryStep == RenownStory_Talk && !late)
            {
                MoveRenownStoryLiveMerc(merc, g_StoryNpcOrigin);
                return Plugin_Continue;
            }
            NoteRenownStoryLive("a talk puts his crate on the map", g_StoryStep == RenownStory_Fetch && HasRenownStoryProps(true));
            MoveRenownStoryLiveMerc(merc, g_StoryCrateOrigin);
        }
        case 2:
        {
            if (g_StoryStep == RenownStory_Fetch && !late)
            {
                return Plugin_Continue;
            }
            NoteRenownStoryLive("the merc takes the crate", g_StoryStep == RenownStory_Return && EntRefToEntIndex(g_StoryCrateRef) == INVALID_ENT_REFERENCE);
            MoveRenownStoryLiveMerc(merc, g_StoryNpcOrigin);
        }
        case 3:
        {
            FakeClientCommand(merc, "voicemenu 0 0");
            if (g_StoryStep == RenownStory_Return && !late)
            {
                MoveRenownStoryLiveMerc(merc, g_StoryNpcOrigin);
                return Plugin_Continue;
            }
            NoteRenownStoryLive("bringing it back ends the story", g_StoryStep == RenownStory_Off);
        }
        default:
        {
            // A second later: removed entities are gone by now.
            NoteRenownStoryLive("nothing of it is left on the map", !HasRenownStoryProps(false) && EntRefToEntIndex(g_StoryGlowRef) == INVALID_ENT_REFERENCE);
            return EndRenownStoryLive();
        }
    }
    g_StoryLiveAct++;
    g_StoryLiveWaited = 0;
    return Plugin_Continue;
}

void MoveRenownStoryLiveMerc(int merc, const float target[3])
{
    if (!SqIsLivingMerc(merc))
    {
        return;
    }
    float spot[3], still[3];
    spot[0] = target[0];
    spot[1] = target[1];
    spot[2] = target[2] + 8.0;
    TeleportEntity(merc, spot, NULL_VECTOR, still);
}

Action EndRenownStoryLive()
{
    StopRenownStory("the check is over");
    g_CvarStory.BoolValue = false;
    int merc = GetClientOfUserId(g_StoryLiveMerc);
    if (merc > 0)
    {
        KickClient(merc, "Renown test");
    }
    PrintToServer("%s story live: DONE failed=%d", RENOWN_TEST_TAG, g_StoryLiveFailed);
    if (FindCommandLineParam("-renown_test_quit"))
    {
        CreateTimer(1.0, Timer_RenownTestQuit, 0);
    }
    return Plugin_Stop;
}
