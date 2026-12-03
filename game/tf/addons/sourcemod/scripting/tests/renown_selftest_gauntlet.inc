// Self-test modes: a Gauntlet run. Test servers only, never shipped.
// Included from renown_selftest_modes.inc.
//
// An entry with the objective "gauntlet" among its parts, such as
// mvm_decoy@expedition+gauntlet#6, plays a whole Gauntlet run with the
// stand-in merc:
//   - renown_objective gauntlet before the map loads, and short picks
//     (renown_gauntlet_pick_seconds);
//   - after every cleared wave it takes a perk the way a merc without the
//     MOTD window does: menuselect in the menu Renown opened, or !perk when
//     the game gave the bot no menu. The second wave's pick is left to time
//     out, so the first offer is taken;
//   - after "#waves" clears the merc goes down a few seconds into every wave
//     (a wipe, the squad is just the merc) until the Spare Parts are gone and
//     Renown ends the run as lost.
// Then the map checks the squad, offers, picks, the held wave, threat, the
// boss wave's Unusual, every wipe and the lost run with its pay.

#define GAUNTLET_PICK_SECONDS "12"
#define GAUNTLET_TIMEOUT_WAVE 2
// A wave of the wipe phase: seconds after it starts before the merc goes down.
#define GAUNTLET_WIPE_AFTER 6.0
#define GAUNTLET_MAX_WIPES 8
#define GAUNTLET_UNUSUALS "glass_cannon,spare_part,killing_spree,phoenix"

char g_EntryObjective[16];
int g_GauntletClears;
int g_GauntletWipes;
bool g_GauntletOver;
float g_GauntletWaveAt;
// The pick the merc owes: its wave, its slot to take, and when.
int g_GauntletPickWave;
float g_GauntletPickAt;
bool g_GauntletMenuShown;
int g_GauntletPartsSeen[GAUNTLET_MAX_WIPES + 1];
int g_GauntletUnusualAfterBoss;
// Waves that started at another threat than waves cleared + 1.
int g_GauntletThreatOff;

bool IsGauntletEntry()
{
    return StrEqual(g_EntryObjective, "gauntlet");
}

// Splits an objective out of the entry's modifier list ("gauntlet", "raid",
// "escort"); what is left are modifiers.
void ParseEntryObjective()
{
    g_EntryObjective[0] = '\0';
    char parts[8][32];
    int count = ExplodeString(g_EntryMods, ",", parts, sizeof(parts), sizeof(parts[]));
    char rest[128];
    rest[0] = '\0';
    for (int index = 0; index < count; index++)
    {
        if (StrEqual(parts[index], "gauntlet") || StrEqual(parts[index], "raid") || StrEqual(parts[index], "escort"))
        {
            strcopy(g_EntryObjective, sizeof(g_EntryObjective), parts[index]);
            continue;
        }
        if (parts[index][0] != '\0')
        {
            Format(rest, sizeof(rest), "%s%s%s", rest, rest[0] != '\0' ? "," : "", parts[index]);
        }
    }
    strcopy(g_EntryMods, sizeof(g_EntryMods), rest);
}

bool g_ObjectiveHooked;

// Before the map change, with renown_mode.
void ApplyEntryObjective()
{
    ConVar objective = FindConVar("renown_objective");
    ConVar pickSeconds = FindConVar("renown_gauntlet_pick_seconds");
    if (objective != null && pickSeconds != null && !g_ObjectiveHooked)
    {
        g_ObjectiveHooked = true;
        objective.AddChangeHook(OnEntryObjectiveChanged);
        pickSeconds.AddChangeHook(OnEntryObjectiveChanged);
    }
    ServerCommand("renown_objective %s", g_EntryObjective[0] != '\0' ? g_EntryObjective : "auto");
    if (IsGauntletEntry())
    {
        ServerCommand("renown_gauntlet_pick_seconds %s", GAUNTLET_PICK_SECONDS);
    }
}

// The server's renown.cfg (written by AutoExecConfig, run on every map start)
// sets renown_objective and the pick time back to its own values: the
// entry's win, as renown_mode's does (OnRenownModeChanged).
public void OnEntryObjectiveChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (!g_Running || g_EntryObjective[0] == '\0')
    {
        return;
    }
    char name[64];
    convar.GetName(name, sizeof(name));
    if (StrEqual(name, "renown_objective") && !StrEqual(newValue, g_EntryObjective))
    {
        convar.SetString(g_EntryObjective);
    }
    else if (IsGauntletEntry() && StrEqual(name, "renown_gauntlet_pick_seconds") && !StrEqual(newValue, GAUNTLET_PICK_SECONDS))
    {
        convar.SetString(GAUNTLET_PICK_SECONDS);
    }
}

void OnGauntletMapStart()
{
    g_GauntletClears = 0;
    g_GauntletWipes = 0;
    g_GauntletOver = false;
    g_GauntletWaveAt = 0.0;
    g_GauntletPickWave = 0;
    g_GauntletPickAt = 0.0;
    g_GauntletMenuShown = false;
    g_GauntletUnusualAfterBoss = -1;
    g_GauntletThreatOff = 0;
}

bool IsGauntletWipePhase()
{
    return IsGauntletEntry() && g_GauntletClears >= (g_EntryWaves > 0 ? g_EntryWaves : 6);
}

// A wave began (WaveBegan).
void OnGauntletWaveBegan()
{
    g_GauntletWaveAt = GetEngineTime();
}

// Each second, from TickModes: the pick owed, and the wipe phase.
void TickGauntlet(int merc)
{
    if (!IsGauntletEntry() || merc <= 0)
    {
        return;
    }
    if (g_GauntletPickWave > 0 && GetEngineTime() >= g_GauntletPickAt)
    {
        TakeGauntletPick(merc);
    }
    if (IsGauntletWipePhase() && !g_GauntletOver && g_State == State_Wave && IsPlayerAlive(merc)
        && g_GauntletWaveAt > 0.0 && GetEngineTime() - g_GauntletWaveAt >= GAUNTLET_WIPE_AFTER)
    {
        Info("gauntlet: the merc goes down to wipe the squad (wipe %d)", g_GauntletWipes + 1);
        // Again a few seconds later if a Phoenix stands them up.
        g_GauntletWaveAt = GetEngineTime();
        ForcePlayerSuicide(merc);
    }
}

// The menu's key when Renown could show the bot a menu, else !perk.
void TakeGauntletPick(int merc)
{
    int wave = g_GauntletPickWave;
    g_GauntletPickWave = 0;
    int slot = 1 + wave % 3;
    if (g_GauntletMenuShown)
    {
        Info("gauntlet: wave %d, the merc takes offer %d in the menu (menuselect %d)", wave, slot, slot);
        FakeClientCommand(merc, "menuselect %d", slot);
    }
    else
    {
        Info("gauntlet: wave %d, the game gave the bot no menu; the merc takes offer %d with !perk %d", wave, slot, slot);
        FakeClientCommand(merc, "sm_perk %d", slot);
    }
}

// Renown's Gauntlet trace lines (Renown_OnTrace).
void OnGauntletTrace(const char[] kind, const char[] detail, int merc)
{
    if (!IsGauntletEntry())
    {
        return;
    }
    if (StrEqual(kind, "gauntlet_offer") && ReadTraceInt(detail, "client") == merc)
    {
        int wave = ReadTraceInt(detail, "wave");
        Info("gauntlet offer: %s", detail);
        if (wave % 5 == 0)
        {
            g_GauntletUnusualAfterBoss = OffersHaveUnusual(detail) ? 1 : 0;
        }
        g_GauntletMenuShown = false;
        if (wave != GAUNTLET_TIMEOUT_WAVE)
        {
            g_GauntletPickWave = wave;
            g_GauntletPickAt = GetEngineTime() + 2.0;
        }
        else
        {
            Info("gauntlet: wave %d's pick is left to time out", wave);
        }
    }
    else if (StrEqual(kind, "gauntlet_menu") && ReadTraceInt(detail, "client") == merc)
    {
        g_GauntletMenuShown = ReadTraceInt(detail, "shown") == 1;
    }
    else if (StrEqual(kind, "gauntlet_wave_clear"))
    {
        g_GauntletClears++;
        Info("gauntlet clear: %s", detail);
    }
    else if (StrEqual(kind, "gauntlet_wipe"))
    {
        if (g_GauntletWipes < GAUNTLET_MAX_WIPES)
        {
            g_GauntletPartsSeen[g_GauntletWipes] = ReadTraceInt(detail, "parts_left");
        }
        g_GauntletWipes++;
        Info("gauntlet wipe: %s", detail);
    }
    else if (StrEqual(kind, "gauntlet_run_over"))
    {
        g_GauntletWipes++;
        g_GauntletOver = true;
        Info("gauntlet run over: %s", detail);
    }
    else if (StrEqual(kind, "gauntlet_wave_start"))
    {
        if (ReadTraceInt(detail, "threat") != ReadTraceInt(detail, "wave"))
        {
            g_GauntletThreatOff++;
        }
        Info("gauntlet_wave_start: %s", detail);
    }
    else if (StrEqual(kind, "gauntlet_pick") && StrContains(detail, "via=timeout") != -1)
    {
        AddTrace(g_TraceMap, "gauntlet_pick_timeout");
        Info("%s: %s", kind, detail);
    }
    else if (StrEqual(kind, "gauntlet_pick") || StrEqual(kind, "gauntlet_paid") || StrEqual(kind, "gauntlet_squad")
        || StrEqual(kind, "gauntlet_picks_open") || StrEqual(kind, "gauntlet_picks_closed") || StrEqual(kind, "gauntlet_hold_leak")
        || StrEqual(kind, "gauntlet_phoenix") || StrEqual(kind, "gauntlet_spare_part"))
    {
        Info("%s: %s", kind, detail);
    }
}

bool OffersHaveUnusual(const char[] detail)
{
    int at = StrContains(detail, "offers=");
    if (at == -1)
    {
        return false;
    }
    char offers[96], ids[3][32];
    BreakString(detail[at + 7], offers, sizeof(offers));
    int count = ExplodeString(offers, ",", ids, sizeof(ids), sizeof(ids[]));
    for (int index = 0; index < count; index++)
    {
        if (StrContains(GAUNTLET_UNUSUALS, ids[index]) != -1)
        {
            return true;
        }
    }
    return false;
}

// A lost wave in the wipe phase is the test's doing (Event_WaveFailed).
bool IsGauntletWipeExpected()
{
    return IsGauntletWipePhase();
}

// The run is over: the map is done once Renown has closed it.
bool IsGauntletDone()
{
    // Also once more waves ran than the clears and wipes can take: a run
    // that never became a Gauntlet does not go on until the time limit.
    return IsGauntletEntry() && (g_GauntletOver || g_GauntletWipes > GAUNTLET_MAX_WIPES || g_WaveIndex >= (g_EntryWaves > 0 ? g_EntryWaves : 6) + GAUNTLET_MAX_WIPES + 1);
}

#include "renown_selftest_gauntlet_checks.inc"
