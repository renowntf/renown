// Self-test modes: the checks at the end of a Gauntlet entry.
// Included from renown_selftest_gauntlet.inc.

void FinishGauntletChecks()
{
    int waves = g_EntryWaves > 0 ? g_EntryWaves : 6;
    CheckGauntletTrace("gauntlet-squad", "gauntlet_squad", 1, "Renown locked the squad at the first wave");
    int offers = TraceCount(g_TraceMap, "gauntlet_offer");
    Result(offers >= waves ? "PASS" : "FAIL", "gauntlet-offers", "%d rounds of offers for %d clears (one merc)", offers, g_GauntletClears);
    int menus = TraceCount(g_TraceMap, "gauntlet_menu");
    int fallbacks = TraceCount(g_TraceMap, "gauntlet_fallback");
    Result(menus >= waves && fallbacks >= waves ? "PASS" : "FAIL", "gauntlet-menu", "the menu fallback opened %d times (%d fallbacks: no REST in Pawn)", menus, fallbacks);
    int picks = TraceCount(g_TraceMap, "gauntlet_pick");
    int timeouts = TraceCount(g_TraceMap, "gauntlet_pick_timeout");
    Result(picks >= waves ? "PASS" : "FAIL", "gauntlet-picks", "%d perks taken, %d of them on the timeout", picks, timeouts);
    Result(timeouts >= 1 ? "PASS" : "FAIL", "gauntlet-timeout", "the wave %d pick left alone took the first offer %d times", GAUNTLET_TIMEOUT_WAVE, timeouts);
    int opened = TraceCount(g_TraceMap, "gauntlet_picks_open");
    int closed = TraceCount(g_TraceMap, "gauntlet_picks_closed");
    int leaks = TraceCount(g_TraceMap, "gauntlet_hold_leak");
    Result(opened >= waves && closed >= opened && leaks == 0 ? "PASS" : "FAIL", "gauntlet-hold", "the next wave waited for %d of %d rounds of picks; robots during a hold: %d", closed, opened, leaks);
    Result(g_GauntletUnusualAfterBoss == 1 ? "PASS" : (g_GauntletUnusualAfterBoss == -1 ? "WARN" : "FAIL"), "gauntlet-boss-unusual", "the offer after boss wave 5 %s", g_GauntletUnusualAfterBoss == 1 ? "has an Unusual" : (g_GauntletUnusualAfterBoss == -1 ? "never came" : "has no Unusual"));
    if (TraceCount(g_TraceMap, "boss_spawn") > 0)
    {
        Result("PASS", "gauntlet-boss", "a Halloween boss joined the boss wave (%d down)", TraceCount(g_TraceMap, "boss_down"));
    }
    else
    {
        Result(g_GauntletClears >= 5 ? "FAIL" : "WARN", "gauntlet-boss", "no Halloween boss came (boss pending %d)", TraceCount(g_TraceMap, "boss_pending"));
    }
    int starts = TraceCount(g_TraceMap, "gauntlet_wave_start");
    Result(starts >= waves ? "PASS" : "FAIL", "gauntlet-waves", "%d wave starts for %d waves", starts, waves);
    bool falling = true;
    int wipes = g_GauntletWipes - (g_GauntletBareWipe ? 1 : 0);
    for (int index = 1; index < wipes && index < GAUNTLET_MAX_WIPES; index++)
    {
        falling = falling && g_GauntletPartsSeen[index] == g_GauntletPartsSeen[index - 1] - 1;
    }
    Result(wipes >= 1 && falling ? "PASS" : "FAIL", "gauntlet-wipe", "%d wipes each cost a Spare Part (parts left after the first: %d)", wipes, wipes >= 1 ? g_GauntletPartsSeen[0] : -1);
    // The lost wave starts again, not wave 1 (#693).
    Result(g_GauntletKeptChecks >= 1 && g_GauntletKeptWrong == 0 ? "PASS" : "FAIL", "gauntlet-wave-kept", "%d waves started after a wipe, TF2 stood at another wave in %d of them", g_GauntletKeptChecks, g_GauntletKeptWrong);
    // A lost wave never ends the run (#239): with no Spare Parts left the
    // wave starts again and the run goes on.
    if (g_GauntletBareWipe && g_GauntletRestarted && g_RunEndDetail[0] == '\0')
    {
        Result("PASS", "gauntlet-no-parts", "the wipe with no Spare Parts left restarted the wave and the run went on");
    }
    else
    {
        Result("FAIL", "gauntlet-no-parts", "wipe with no parts %d, wave again %d, run end: %s", g_GauntletBareWipe, g_GauntletRestarted, g_RunEndDetail[0] != '\0' ? g_RunEndDetail : "none");
    }
    // The merc is paid when they leave, the map changes or the run ends; the
    // run still goes on when the map's checks are made.
    if (TraceCount(g_TraceMap, "gauntlet_paid") > 0 || g_RunEndDetail[0] != '\0')
    {
        CheckGauntletTrace("gauntlet-paid", "gauntlet_paid", 1, "the merc was paid for the run's waves");
    }
    else
    {
        Result("WARN", "gauntlet-paid", "the run goes on, so the merc is paid at the map change (not seen here)");
    }
}

void CheckGauntletTrace(const char[] check, const char[] kind, int least, const char[] what)
{
    int count = TraceCount(g_TraceMap, kind);
    if (count >= least)
    {
        Result("PASS", check, "%s (%s x%d)", what, kind, count);
        return;
    }
    Result("FAIL", check, "%s: %s seen %d times, at least %d wanted", what, kind, count, least);
}
