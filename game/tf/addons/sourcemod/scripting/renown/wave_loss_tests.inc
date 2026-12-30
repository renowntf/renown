#if defined _RENOWN_WAVE_LOSS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_LOSS_TESTS_INCLUDED

// A lost wave never ends the run (events.inc, renowntf/renown#239): in every
// mode with waves (a Mission, Attack on Teufort, an Expedition, a Raid, an
// Escort, a Gauntlet with no Spare Parts left), a lost wave
// restarts the wave, the run goes on and the map is not left. Included from
// tests.inc.

// Sends one mvm_wave_failed through Renown's event handler, as if a wave
// were being played in this mode with this objective (waveRunning false: as
// a mission reset with no wave being played). True when the run is
// still going after it and the mission is not over.
bool RenownWaveLossKeepsRun(RenownMode mode, const char[] objective = "none", int spareParts = 3, bool waveRunning = true)
{
    RenownMode savedMode = g_Mode;
    bool savedRun = g_RunActive;
    bool savedWave = g_LiveWaveRunning;
    int savedParts = g_GauntletSpareParts;
    RenownObjective savedOff = g_RenownObjectiveOff;
    char savedObjective[16];
    GetConVarString(g_CvarObjective, savedObjective, sizeof(savedObjective));
    g_Mode = mode;
    g_RunActive = true;
    g_LiveWaveRunning = waveRunning;
    g_GauntletSpareParts = spareParts;
    g_RenownObjectiveOff = RenownObjective_None;
    SetConVarString(g_CvarObjective, objective);
    Event event = CreateEvent("mvm_wave_failed", true);
    if (event != null)
    {
        HandleRenownGameEvent(event, "mvm_wave_failed");
        event.Cancel();
    }
    bool kept = event != null && g_RunActive && !g_LiveWaveRunning && !IsRenownMissionOver() && !IsRenownRunLost();
    SetConVarString(g_CvarObjective, savedObjective);
    g_RenownObjectiveOff = savedOff;
    g_GauntletSpareParts = savedParts;
    g_Mode = savedMode;
    g_RunActive = savedRun;
    g_LiveWaveRunning = savedWave;
    return kept;
}

public void RenownTest_WaveLoss()
{
    AssertTrue("a lost wave in a Mission restarts it and the run goes on", RenownWaveLossKeepsRun(Mode_Rift));
    AssertTrue("a lost wave in Attack on Teufort restarts it and the run goes on", RenownWaveLossKeepsRun(Mode_Aot));
    AssertTrue("a lost wave in an Expedition restarts it and the run goes on", RenownWaveLossKeepsRun(Mode_Expedition));
    AssertTrue("a lost wave in a Raid restarts it and the run goes on", RenownWaveLossKeepsRun(Mode_Expedition, "raid"));
    AssertTrue("a lost wave in an Escort restarts it and the run goes on", RenownWaveLossKeepsRun(Mode_Expedition, "escort"));
    AssertTrue("a lost Gauntlet wave with no Spare Parts restarts it and the run goes on", RenownWaveLossKeepsRun(Mode_Expedition, "gauntlet", 0));
}
