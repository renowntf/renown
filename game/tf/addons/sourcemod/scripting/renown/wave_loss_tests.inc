#if defined _RENOWN_WAVE_LOSS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_LOSS_TESTS_INCLUDED

// A lost wave never ends the run (events.inc): in a Mission, Attack on
// Teufort and an Expedition, TF2's mvm_wave_failed during a wave restarts the
// wave and the run goes on. Included from tests.inc.

// Sends one mvm_wave_failed through Renown's event handler, as if a wave
// were being played in this mode. True when the run is still going after it.
bool RenownWaveLossKeepsRun(RenownMode mode)
{
    RenownMode savedMode = g_Mode;
    bool savedRun = g_RunActive;
    bool savedWave = g_LiveWaveRunning;
    g_Mode = mode;
    g_RunActive = true;
    g_LiveWaveRunning = true;
    Event event = CreateEvent("mvm_wave_failed", true);
    if (event != null)
    {
        HandleRenownGameEvent(event, "mvm_wave_failed");
        event.Cancel();
    }
    bool kept = event != null && g_RunActive && !g_LiveWaveRunning;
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
}
