#if defined _RENOWN_SQ_CIVILIAN_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_CIVILIAN_INCLUDED

// The Civilian mode (renowntf/renown#188): a run objective like Raid and
// Escort, one wave and one mission (mission_end.inc). Three friendly
// Engineers stand at open spots away from the robots' spawn; the robots get
// a marker on each and still come for the mercs (the pressure marker). Each
// Engineer's health shows on the HUD, and a label over each shows where it
// is. One Engineer down loses the wave: it starts again with fresh
// Engineers and the run goes on (#239). Every Engineer up when the clock
// runs out wins the mission and pays renown_civilian_xp. Their health grows
// with the squad; the robots already scale with the squad and the
// modifiers (robot_scale.inc).

ConVar g_SqCvarCivilianSeconds;
ConVar g_SqCvarCivilianEngineers;
ConVar g_SqCvarCivilianHealth;
ConVar g_SqCvarCivilianHealthPerMerc;
ConVar g_SqCvarCivilianHealthMax;
ConVar g_SqCvarCivilianXp;

bool g_SqCivilianActive;
int g_SqCivilianWanted;
// The last Civilian's end, for the live check: 1 won, -1 lost, 0 none yet.
int g_SqCivilianOutcome;

void CreateSqCivilianConVars()
{
    g_SqCvarCivilianSeconds = CreateConVar("renown_civilian_seconds", "480", "Civilian: seconds every Engineer must stay up to win the mission", FCVAR_NOTIFY, true, 5.0, true, 3600.0);
    g_SqCvarCivilianEngineers = CreateConVar("renown_civilian_engineers", "3", "Civilian: friendly Engineers to keep alive", FCVAR_NOTIFY, true, 1.0, true, float(SQ_MAX_ENGINEERS));
    g_SqCvarCivilianHealth = CreateConVar("renown_civilian_health", "500", "Civilian: each Engineer's health with one merc", FCVAR_NOTIFY, true, 125.0, true, 5000.0);
    g_SqCvarCivilianHealthPerMerc = CreateConVar("renown_civilian_health_per_merc", "100", "Civilian and Protect: Engineer health added for every merc past the first", FCVAR_NOTIFY, true, 0.0, true, 1000.0);
    g_SqCvarCivilianHealthMax = CreateConVar("renown_civilian_health_max", "1200", "Civilian and Protect: most health an Engineer gets (0: no cap)", FCVAR_NOTIFY, true, 0.0, true, 10000.0);
    g_SqCvarCivilianXp = CreateConVar("renown_civilian_xp", "500", "Civilian: XP every merc gets when the mission is won", FCVAR_NOTIFY, true, 0.0);
}

void SqCivilianMapStart()
{
    g_SqCivilianActive = false;
    g_SqCivilianOutcome = 0;
}

bool IsSideQuestCivilianActive()
{
    return g_SqCivilianActive;
}

// Engineer health for this squad (Civilian and Protect).
int SqScaledEngineerHealth(int base)
{
    return SqEngineerHealth(base, g_SqCvarCivilianHealthPerMerc.IntValue, SqSquadSize(), g_SqCvarCivilianHealthMax.IntValue);
}

// False when the map has no room for the Engineers this time
// (run_objective.inc holds the objective then).
bool StartSideQuestCivilian()
{
    if (g_SqCivilianActive)
    {
        return true;
    }
    int wanted = g_SqCvarCivilianEngineers.IntValue;
    int health = SqScaledEngineerHealth(g_SqCvarCivilianHealth.IntValue);
    if (SqSpawnEngineers(wanted, health) < wanted)
    {
        SqLog("civilian waits", "no open ground for %d Engineers", wanted);
        SqHoldCivilian("no open ground for the Engineers");
        return false;
    }
    int seconds = g_SqCvarCivilianSeconds.IntValue;
    g_SqCivilianActive = true;
    g_SqCivilianWanted = wanted;
    SqStartClock(seconds);
    char clock[16];
    SqFormatClock(seconds, clock, sizeof(clock));
    EmitSoundToAll(SQ_SOUND_START);
    RenownChatAll("Keep all {value}%d Engineers{reset} alive for %s", wanted, clock);
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "CIVILIAN\nKeep all %d Engineers alive\n%s on the clock", wanted, clock);
    ShowRenownAnnouncement(announcement);
    RenownTrace("civilian_start", "engineers=%d health=%d seconds=%d", wanted, health, seconds);
    SqLog("civilian started", "%d Engineers, %d health each, %d s", wanted, health, seconds);
    return true;
}

void StopSideQuestCivilian()
{
    if (!g_SqCivilianActive)
    {
        return;
    }
    g_SqCivilianActive = false;
    SqStopClock();
    SqHudClear();
    SqRemoveEngineers();
}

void TickSideQuestCivilian()
{
    if (!g_SqCivilianActive)
    {
        return;
    }
    if (!SqRunLive() || !SqIsCivilianRun())
    {
        StopSideQuestCivilian();
        return;
    }
    SqHudBegin("CIVILIAN", SqClockLeft());
    int fallen = SqTickEngineers();
    int outcome = SqCivilianOutcome(fallen == -1 ? g_SqCivilianWanted : 0, g_SqCivilianWanted, SqTickClock("Civilian"));
    if (outcome < 0)
    {
        LoseSideQuestCivilian(fallen);
        return;
    }
    if (outcome > 0)
    {
        WinSideQuestCivilian();
        return;
    }
    SqHudDraw(219, 164, 65, SQ_TICK + 0.3);
}

void LoseSideQuestCivilian(int slot)
{
    char name[16];
    strcopy(name, sizeof(name), g_SqEngineerNames[slot]);
    g_SqCivilianOutcome = -1;
    RenownTrace("civilian_lost", "engineer=%s", name);
    SqLog("civilian lost", "%s is down, the wave starts again", name);
    EmitSoundToAll(SQ_SOUND_FAIL);
    RenownChatAll("{error}%s is down{reset}, the wave starts again", name);
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "CIVILIAN FAILED\n%s is down\nThe wave starts again", name);
    ShowRenownAnnouncement(announcement);
    StopSideQuestCivilian();
    SqLoseWave("an Engineer is down");
}

void WinSideQuestCivilian()
{
    int wanted = g_SqCivilianWanted;
    g_SqCivilianOutcome = 1;
    RenownTrace("civilian_won", "engineers=%d", wanted);
    SqLog("civilian won", "all %d Engineers up when the clock ran out", wanted);
    StopSideQuestCivilian();
    int xp = SqPayTeam(g_SqCvarCivilianXp.IntValue, SQ_SOUND_SUCCESS);
    char announcement[160];
    if (xp > 0)
    {
        RenownChatAll("{value}Every Engineer made it{reset}, {xp}+%d XP{reset} each", xp);
        FormatEx(announcement, sizeof(announcement), "CIVILIAN COMPLETE\nEvery Engineer made it\n+%d XP for every merc", xp);
    }
    else
    {
        RenownChatAll("{value}Every Engineer made it{reset}");
        strcopy(announcement, sizeof(announcement), "CIVILIAN COMPLETE\nEvery Engineer made it");
    }
    ShowRenownAnnouncement(announcement);
    SqWinRun("every Engineer made it");
}
