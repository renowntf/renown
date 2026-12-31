#if defined _RENOWN_ONE_WAVE_INCLUDED
    #endinput
#endif
#define _RENOWN_ONE_WAVE_INCLUDED

// An Expedition, a Raid and an Escort are one wave. Underneath, TF2's
// endless MvM still sends the robots in batches, and Renown still uses each
// cleared batch as a quiet checkpoint (saves, the Teleporter's rhythm).
// Players never see one: TF2's HUD stays on wave 1, there is no wave start
// or clear announcement, sound or music, and the words they read never
// count waves.
//
// A plain Expedition, a Raid and an Escort are endless survival (#88, #161)
// on top: the robot icons show no count and the bar never empties, the next
// batch comes a second later, and mercs respawn where they fell. A Raid or
// an Escort won or lost starts a new one a moment later
// (objective_endless.inc). A Gauntlet keeps
// its waves: its perks and Spare Parts run wave by wave.

// The wave TF2 is on underneath while its HUD shows 1. 0 when nothing is
// held (another mode, or TF2 is really on wave 1).
int g_RenownHiddenWave;
// The first batch of the run was announced; the rest are quiet.
bool g_RenownOneWaveAnnounced;
int g_RenownOneWaveObjectiveRef = INVALID_ENT_REFERENCE;
float g_RenownOneWaveFindAt;

// TF2's robot icon flags (tf_objective_resource). A support icon shows no
// count, the way TF2 shows its endless support robots.
#define RENOWN_ONE_WAVE_CLASS_NORMAL 1
#define RENOWN_ONE_WAVE_CLASS_SUPPORT 2
#define RENOWN_ONE_WAVE_CLASS_MISSION 4
#define RENOWN_ONE_WAVE_CLASS_MINIBOSS 8
#define RENOWN_ONE_WAVE_ICON_SLOTS 31

char g_RenownOneWaveFlagProps[2][] = { "m_nMannVsMachineWaveClassFlags", "m_nMannVsMachineWaveClassFlags2" };
// The batch's real robot total while TF2's bar is held full (0 elsewhere).
int g_RenownOneWaveEnemies;
// Icon slots this plugin marked as support, one bit a slot, per icon table.
int g_RenownOneWaveFlagged[2];

void InitRenownOneWave()
{
    HookEventEx("teamplay_broadcast_audio", Event_RenownOneWaveAudio, EventHookMode_Pre);
}

// The pure rule: an Expedition with no objective, a Raid or an Escort.
bool RenownIsOneWaveRun(bool expedition, RenownObjective objective)
{
    return expedition && (objective == RenownObjective_None || objective == RenownObjective_Raid || objective == RenownObjective_Escort || objective == RenownObjective_Civilian || objective == RenownObjective_Fort);
}

bool IsRenownOneWaveRun()
{
    return RenownIsOneWaveRun(g_Mode == Mode_Expedition, GetRenownRunObjective());
}

// The pure rule: an Expedition plays endless (#88), Raid and Escort too
// (#161). A Gauntlet keeps its Spare Parts, and a Civilian (#188) or a Fort
// (#185) ends when its clock runs out with the objective still up.
bool RenownIsEndlessRun(bool expedition, RenownObjective objective)
{
    return expedition && objective != RenownObjective_Gauntlet && objective != RenownObjective_Civilian && objective != RenownObjective_Fort;
}

bool IsRenownEndlessRun()
{
    return RenownIsEndlessRun(g_Mode == Mode_Expedition, GetRenownRunObjective());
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

// The wave to keep hidden when TF2 starts a wave. waveIndex is TF2's own
// count from 0, -1 when it is not known. On its first wave nothing is hidden:
// a restart vote or a mission reset went back there, and the held HUD, which
// shows 1 all the time, cannot tell that.
int RenownHiddenWaveAtStart(int waveIndex, int hidden)
{
    return waveIndex == 0 ? 0 : hidden;
}

void SyncRenownHiddenWave(int waveIndex)
{
    g_RenownHiddenWave = RenownHiddenWaveAtStart(waveIndex, g_RenownHiddenWave);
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
    g_RenownOneWaveEnemies = 0;
    g_RenownOneWaveFlagged[0] = 0;
    g_RenownOneWaveFlagged[1] = 0;
}

// The pure rule: a robot icon TF2 would count shows as support (no count).
// Support and mission icons stay as they are.
int RenownOneWaveIconFlags(int flags)
{
    if ((flags & (RENOWN_ONE_WAVE_CLASS_NORMAL | RENOWN_ONE_WAVE_CLASS_MINIBOSS)) == 0 || (flags & (RENOWN_ONE_WAVE_CLASS_SUPPORT | RENOWN_ONE_WAVE_CLASS_MISSION)) != 0)
    {
        return flags;
    }
    return flags | RENOWN_ONE_WAVE_CLASS_SUPPORT;
}

// The batch's real robot total; TF2's own value reads 0 while the bar is held.
int GetRenownOneWaveEnemies()
{
    return g_RenownOneWaveEnemies;
}

bool IsRenownOneWaveBarHeld()
{
    return g_RenownOneWaveEnemies > 0 || g_RenownOneWaveFlagged[0] != 0 || g_RenownOneWaveFlagged[1] != 0;
}

// Every frame of an Expedition: nothing on the wave bar counts down. TF2
// only redraws the bar while the wave's total is above 0, so with 0 it
// stays full; every icon shows as support, with no count. The server still
// counts each icon by its name and its normal or giant flag, which stay.
void HoldRenownOneWaveBar(int objective)
{
    if (HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount"))
    {
        int enemies = GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount");
        if (enemies > 0)
        {
            g_RenownOneWaveEnemies = enemies;
            SetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount", 0);
        }
    }
    for (int table = 0; table < 2; table++)
    {
        if (!HasEntProp(objective, Prop_Send, g_RenownOneWaveFlagProps[table]))
        {
            continue;
        }
        int size = GetEntPropArraySize(objective, Prop_Send, g_RenownOneWaveFlagProps[table]);
        if (size > RENOWN_ONE_WAVE_ICON_SLOTS)
        {
            size = RENOWN_ONE_WAVE_ICON_SLOTS;
        }
        for (int index = 0; index < size; index++)
        {
            int flags = GetEntProp(objective, Prop_Send, g_RenownOneWaveFlagProps[table], _, index);
            int bit = 1 << index;
            // TF2 wrote this slot again (a new batch): not ours any more.
            if ((flags & RENOWN_ONE_WAVE_CLASS_SUPPORT) == 0)
            {
                g_RenownOneWaveFlagged[table] &= ~bit;
            }
            int shown = RenownOneWaveIconFlags(flags);
            if (shown != flags)
            {
                SetEntProp(objective, Prop_Send, g_RenownOneWaveFlagProps[table], shown, _, index);
                g_RenownOneWaveFlagged[table] |= bit;
            }
        }
    }
}

// Another mode on this map: TF2's own bar and icons come back.
void ReleaseRenownOneWaveBar(int objective)
{
    if (g_RenownOneWaveEnemies > 0 && HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount") && GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount") == 0)
    {
        SetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount", g_RenownOneWaveEnemies);
    }
    for (int table = 0; table < 2; table++)
    {
        if (g_RenownOneWaveFlagged[table] == 0 || !HasEntProp(objective, Prop_Send, g_RenownOneWaveFlagProps[table]))
        {
            continue;
        }
        int size = GetEntPropArraySize(objective, Prop_Send, g_RenownOneWaveFlagProps[table]);
        if (size > RENOWN_ONE_WAVE_ICON_SLOTS)
        {
            size = RENOWN_ONE_WAVE_ICON_SLOTS;
        }
        for (int index = 0; index < size; index++)
        {
            if ((g_RenownOneWaveFlagged[table] & (1 << index)) == 0)
            {
                continue;
            }
            int flags = GetEntProp(objective, Prop_Send, g_RenownOneWaveFlagProps[table], _, index);
            SetEntProp(objective, Prop_Send, g_RenownOneWaveFlagProps[table], flags & ~RENOWN_ONE_WAVE_CLASS_SUPPORT, _, index);
        }
    }
    g_RenownOneWaveEnemies = 0;
    g_RenownOneWaveFlagged[0] = 0;
    g_RenownOneWaveFlagged[1] = 0;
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

// Every frame: TF2's HUD shows wave 1 for the whole Expedition, Raid or
// Escort; in endless survival its bar never counts down either. Only on MvM
// maps; Attack on Teufort reads the wave from the same place.
void TickRenownOneWaveHud()
{
    bool hold = IsRenownOneWaveRun() && IsMvMMap() && !g_RenownAotRuntime;
    bool holdBar = hold && IsRenownEndlessRun();
    if (!hold && g_RenownHiddenWave == 0 && !IsRenownOneWaveBarHeld())
    {
        return;
    }
    int objective = FindRenownOneWaveObjective();
    if (objective == -1)
    {
        return;
    }
    if (!holdBar && IsRenownOneWaveBarHeld())
    {
        // Not endless survival: TF2's own bar and icons come back.
        ReleaseRenownOneWaveBar(objective);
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
    if (holdBar)
    {
        HoldRenownOneWaveBar(objective);
    }
}

// Every frame (renown.sp OnGameFrame).
void TickRenownFrame()
{
    TickRenownOneWaveHud();
    TickRenownTimerPanel();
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
        if (IsRenownEndlessRun() && GetRenownRunObjective() == RenownObjective_None)
        {
            ShowRenownAnnouncement("EXPEDITION\nEndless survival: the robots never stop\nYou respawn where you fell");
        }
        AnnounceRenownPlaylistWave();
    }
    return true;
}

// A batch was cleared (events_waves.inc). True when handled here: no clear
// announcement or sound, the fight just goes on.
bool AnnounceRenownOneWaveCheckpoint()
{
    return IsRenownOneWaveRun();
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
    AssertTrue("one wave: a Civilian", RenownIsOneWaveRun(true, RenownObjective_Civilian));
    AssertTrue("one wave: a Fort", RenownIsOneWaveRun(true, RenownObjective_Fort));
    AssertFalse("one wave: a Gauntlet keeps its waves", RenownIsOneWaveRun(true, RenownObjective_Gauntlet));
    AssertFalse("one wave: Missions keep their waves", RenownIsOneWaveRun(false, RenownObjective_None));
    AssertTrue("endless: a plain Expedition", RenownIsEndlessRun(true, RenownObjective_None));
    AssertTrue("endless: a Raid", RenownIsEndlessRun(true, RenownObjective_Raid));
    AssertTrue("endless: an Escort", RenownIsEndlessRun(true, RenownObjective_Escort));
    AssertTrue("no Tanks: a plain Expedition", IsRenownTankFreeRun(true, RenownObjective_None, false));
    AssertTrue("no Tanks: a Raid", IsRenownTankFreeRun(true, RenownObjective_Raid, false));
    AssertTrue("no Tanks: an Escort", IsRenownTankFreeRun(true, RenownObjective_Escort, false));
    AssertFalse("no Tanks: a Gauntlet keeps them", IsRenownTankFreeRun(true, RenownObjective_Gauntlet, false));
    AssertFalse("no Tanks: Missions keep them", IsRenownTankFreeRun(false, RenownObjective_None, false));
    AssertFalse("no Tanks: renown_expedition_tanks 1 keeps them", IsRenownTankFreeRun(true, RenownObjective_Raid, true));
    char headline[128];
    FormatRenownObjectiveEnd(headline, sizeof(headline), true, "RAID CLEARED", "raid", "The robots lose this round");
    AssertStrEq("endless: a cleared raid names the next one", headline, "RAID CLEARED\nA new raid starts in 10 s");
    FormatRenownObjectiveEnd(headline, sizeof(headline), false, "RAID CLEARED", "raid", "The robots lose this round");
    AssertStrEq("endless: a one-mission run keeps its last line", headline, "RAID CLEARED\nThe robots lose this round");
    AssertFalse("endless: a Gauntlet ends", RenownIsEndlessRun(true, RenownObjective_Gauntlet));
    AssertFalse("endless: a Civilian ends", RenownIsEndlessRun(true, RenownObjective_Civilian));
    AssertFalse("endless: a Fort ends", RenownIsEndlessRun(true, RenownObjective_Fort));
    AssertFalse("endless: Missions end", RenownIsEndlessRun(false, RenownObjective_None));
    AssertEq("one wave: the held HUD reads TF2's wave", RenownOneWaveRead(1, 7), 7);
    AssertEq("one wave: wave 1 reads 1", RenownOneWaveRead(1, 0), 1);
    AssertEq("one wave: a wave TF2 just set reads as it is", RenownOneWaveRead(8, 7), 8);
    AssertEq("one wave: no resource reads 0", RenownOneWaveRead(0, 7), 0);
    AssertEq("one wave: a restarted mission forgets the old wave", RenownOneWaveRead(1, RenownHiddenWaveAtStart(0, 12)), 1);
    AssertEq("one wave: a lost wave that starts again stays", RenownOneWaveRead(1, RenownHiddenWaveAtStart(11, 12)), 12);
    AssertEq("one wave: an unknown wave start changes nothing", RenownHiddenWaveAtStart(-1, 12), 12);
    AssertTrue("one wave: wave end line blocked", IsRenownWaveBreakSound("Announcer.MVM_Wave_End"));
    AssertTrue("one wave: wave start music blocked", IsRenownWaveBreakSound("music.mvm_start_wave"));
    AssertTrue("one wave: last wave music blocked", IsRenownWaveBreakSound("music.mvm_end_last_wave"));
    AssertFalse("one wave: Tank alert kept", IsRenownWaveBreakSound("Announcer.MVM_Tank_Alert"));
    AssertFalse("one wave: bomb lines kept", IsRenownWaveBreakSound("Announcer.MVM_Bomb_Alert_Near_Hatch"));
    AssertEq("one wave: a robot icon shows no count", RenownOneWaveIconFlags(RENOWN_ONE_WAVE_CLASS_NORMAL), RENOWN_ONE_WAVE_CLASS_NORMAL | RENOWN_ONE_WAVE_CLASS_SUPPORT);
    AssertEq("one wave: a giant icon shows no count", RenownOneWaveIconFlags(RENOWN_ONE_WAVE_CLASS_MINIBOSS | 16), RENOWN_ONE_WAVE_CLASS_MINIBOSS | 16 | RENOWN_ONE_WAVE_CLASS_SUPPORT);
    AssertEq("one wave: a support icon stays", RenownOneWaveIconFlags(RENOWN_ONE_WAVE_CLASS_NORMAL | RENOWN_ONE_WAVE_CLASS_SUPPORT), RENOWN_ONE_WAVE_CLASS_NORMAL | RENOWN_ONE_WAVE_CLASS_SUPPORT);
    AssertEq("one wave: a mission icon stays", RenownOneWaveIconFlags(RENOWN_ONE_WAVE_CLASS_MISSION), RENOWN_ONE_WAVE_CLASS_MISSION);
    AssertEq("one wave: an empty slot stays", RenownOneWaveIconFlags(0), 0);
    char text[16];
    FormatRenownOneWaveTime(754, text, sizeof(text));
    AssertStrEq("one wave: 12:34", text, "12:34");
    FormatRenownOneWaveTime(3725, text, sizeof(text));
    AssertStrEq("one wave: an hour", text, "1:02:05");
}
#endif
