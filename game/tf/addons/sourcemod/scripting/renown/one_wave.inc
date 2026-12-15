#if defined _RENOWN_ONE_WAVE_INCLUDED
    #endinput
#endif
#define _RENOWN_ONE_WAVE_INCLUDED

// An Expedition, a Raid and an Escort are one wave, and one mission that
// ends (mission_end.inc). Underneath, TF2's endless MvM still sends the
// robots in batches, and Renown still uses each cleared batch as a quiet
// checkpoint (threat, saves, stars, the Teleporter's rhythm). Players never
// see one: TF2's HUD stays on wave 1, there is no wave start or clear
// announcement, sound or music, and the words they read never count waves.
// A Gauntlet keeps its waves: its perks and Spare Parts run wave by wave.

// The wave TF2 is on underneath while its HUD shows 1. 0 when nothing is
// held (another mode, or TF2 is really on wave 1).
int g_RenownHiddenWave;
// The first batch of the run was announced; the rest are quiet.
bool g_RenownOneWaveAnnounced;
int g_RenownOneWaveObjectiveRef = INVALID_ENT_REFERENCE;
float g_RenownOneWaveFindAt;

void InitRenownOneWave()
{
    HookEventEx("teamplay_broadcast_audio", Event_RenownOneWaveAudio, EventHookMode_Pre);
}

// The pure rule: an Expedition with no objective, a Raid or an Escort.
bool RenownIsOneWaveRun(bool expedition, RenownObjective objective)
{
    return expedition && (objective == RenownObjective_None || objective == RenownObjective_Raid || objective == RenownObjective_Escort);
}

bool IsRenownOneWaveRun()
{
    return RenownIsOneWaveRun(g_Mode == Mode_Expedition, GetRenownRunObjective());
}

// The wave the plugin reads: TF2's own, also while the HUD is held on 1.
int RenownOneWaveRead(int shown, int hidden)
{
    return shown == 1 && hidden > 1 ? hidden : shown;
}

int GetRenownHiddenWave()
{
    return g_RenownHiddenWave;
}

// TF2's wave start, wave end and last wave lines and music.
char g_RenownWaveBreakMarks[][] = { "wave_start", "wave_end", "start_wave", "end_wave", "mid_wave", "last_wave", "final_wave", "wave_complete" };

bool IsRenownWaveBreakSound(const char[] sound)
{
    for (int index = 0; index < sizeof(g_RenownWaveBreakMarks); index++)
    {
        if (StrContains(sound, g_RenownWaveBreakMarks[index], false) != -1)
        {
            return true;
        }
    }
    return false;
}

public Action Event_RenownOneWaveAudio(Event event, const char[] name, bool dontBroadcast)
{
    if (!IsRenownOneWaveRun())
    {
        return Plugin_Continue;
    }
    char sound[64];
    event.GetString("sound", sound, sizeof(sound));
    return IsRenownWaveBreakSound(sound) ? Plugin_Handled : Plugin_Continue;
}

void RenownOneWaveMapStart()
{
    g_RenownHiddenWave = 0;
    g_RenownOneWaveAnnounced = false;
    g_RenownOneWaveObjectiveRef = INVALID_ENT_REFERENCE;
    g_RenownOneWaveFindAt = 0.0;
}

// A new run: its first batch is announced again.
void OnRenownOneWaveRunStarted()
{
    g_RenownOneWaveAnnounced = false;
}

int FindRenownOneWaveObjective()
{
    int objective = EntRefToEntIndex(g_RenownOneWaveObjectiveRef);
    if (objective > 0 && IsValidEntity(objective))
    {
        return objective;
    }
    // At most once a second: this runs every frame.
    float now = GetGameTime();
    if (now < g_RenownOneWaveFindAt)
    {
        return -1;
    }
    g_RenownOneWaveFindAt = now + 1.0;
    objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount"))
    {
        return -1;
    }
    g_RenownOneWaveObjectiveRef = EntIndexToEntRef(objective);
    return objective;
}

// Every frame: TF2's HUD shows wave 1 for the whole Expedition. Only on MvM
// maps; Attack on Teufort reads the wave from the same place.
void TickRenownOneWaveHud()
{
    bool hold = IsRenownOneWaveRun() && IsMvMMap() && !g_RenownAotRuntime;
    if (!hold && g_RenownHiddenWave == 0)
    {
        return;
    }
    int objective = FindRenownOneWaveObjective();
    if (objective == -1)
    {
        return;
    }
    int shown = GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount");
    if (!hold)
    {
        // Another mode on this map: TF2's own wave back on the HUD.
        if (shown == 1 && g_RenownHiddenWave > 1)
        {
            SetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount", g_RenownHiddenWave);
        }
        g_RenownHiddenWave = 0;
        return;
    }
    if (shown != 1 && shown > 0)
    {
        g_RenownHiddenWave = shown;
        SetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount", 1);
    }
}

// Every frame (renown.sp OnGameFrame).
void TickRenownFrame()
{
    TickRenownInvasionFrame();
    TickRenownOneWaveHud();
}

// A batch started (events_waves.inc). True when the wave start was handled
// here: only the run's first batch is announced. A Raid or an Escort
// announces its objective a moment later (run_objective.inc).
bool AnnounceRenownOneWaveStart()
{
    if (!IsRenownOneWaveRun())
    {
        return false;
    }
    if (!g_RenownOneWaveAnnounced)
    {
        g_RenownOneWaveAnnounced = true;
        PlayRenownWaveStartSound();
        if (GetRenownRunObjective() == RenownObjective_None)
        {
            ShowRenownAnnouncement("EXPEDITION\nOne wave, the robots never stop\nHold out to win");
        }
        AnnounceRenownPlaylistWave();
    }
    return true;
}

// A batch was cleared (events_waves.inc). True when handled here: no clear
// announcement or sound, only news when threat went up.
bool AnnounceRenownOneWaveCheckpoint(int threatBefore)
{
    if (!IsRenownOneWaveRun())
    {
        return false;
    }
    int threat = GetRenownThreat();
    if (threat > threatBefore)
    {
        char announcement[96];
        FormatEx(announcement, sizeof(announcement), "THREAT %d\nThe robots get tougher", threat);
        ShowRenownAnnouncement(announcement);
    }
    return true;
}

// "12:34" for a merc's time in the Expedition.
void FormatRenownOneWaveTime(int seconds, char[] buffer, int maxlen)
{
    if (seconds < 0)
    {
        seconds = 0;
    }
    if (seconds >= 3600)
    {
        FormatEx(buffer, maxlen, "%d:%02d:%02d", seconds / 3600, (seconds / 60) % 60, seconds % 60);
        return;
    }
    FormatEx(buffer, maxlen, "%d:%02d", seconds / 60, seconds % 60);
}

#if defined RENOWN_TESTS
public void RenownTest_OneWave()
{
    AssertTrue("one wave: a plain Expedition", RenownIsOneWaveRun(true, RenownObjective_None));
    AssertTrue("one wave: a Raid", RenownIsOneWaveRun(true, RenownObjective_Raid));
    AssertTrue("one wave: an Escort", RenownIsOneWaveRun(true, RenownObjective_Escort));
    AssertFalse("one wave: a Gauntlet keeps its waves", RenownIsOneWaveRun(true, RenownObjective_Gauntlet));
    AssertFalse("one wave: Missions keep their waves", RenownIsOneWaveRun(false, RenownObjective_None));
    AssertEq("one wave: the held HUD reads TF2's wave", RenownOneWaveRead(1, 7), 7);
    AssertEq("one wave: wave 1 reads 1", RenownOneWaveRead(1, 0), 1);
    AssertEq("one wave: a wave TF2 just set reads as it is", RenownOneWaveRead(8, 7), 8);
    AssertEq("one wave: no resource reads 0", RenownOneWaveRead(0, 7), 0);
    AssertTrue("one wave: wave end line blocked", IsRenownWaveBreakSound("Announcer.MVM_Wave_End"));
    AssertTrue("one wave: wave start music blocked", IsRenownWaveBreakSound("music.mvm_start_wave"));
    AssertTrue("one wave: last wave music blocked", IsRenownWaveBreakSound("music.mvm_end_last_wave"));
    AssertFalse("one wave: Tank alert kept", IsRenownWaveBreakSound("Announcer.MVM_Tank_Alert"));
    AssertFalse("one wave: bomb lines kept", IsRenownWaveBreakSound("Announcer.MVM_Bomb_Alert_Near_Hatch"));
    char text[16];
    FormatRenownOneWaveTime(754, text, sizeof(text));
    AssertStrEq("one wave: 12:34", text, "12:34");
    FormatRenownOneWaveTime(3725, text, sizeof(text));
    AssertStrEq("one wave: an hour", text, "1:02:05");
}
#endif
