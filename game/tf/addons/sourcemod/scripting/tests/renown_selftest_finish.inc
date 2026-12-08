// Self-test modes: the map's AOT and Renown checks at the end.
// Included from renown_selftest_modes.inc.

// The map's AOT and Renown checks, before its summary line.
void FinishModesMap(int wavesRun, int wavesPassed, int maxWaves, bool capped)
{
    FinishAotTraceChecks();
    if (!HasRenownTrace())
    {
        return;
    }
    // The run.
    char mode[16];
    mode[0] = '\0';
    int at = StrContains(g_RunStartDetail, "mode=");
    if (at != -1)
    {
        BreakString(g_RunStartDetail[at + 5], mode, sizeof(mode));
    }
    if (g_RunStartDetail[0] == '\0')
    {
        Result("FAIL", "run", "Renown never started a run");
    }
    else if (StrEqual(mode, g_EntryMode))
    {
        Result("PASS", "run", "Renown started a %s run (%s)", mode, g_RunStartDetail);
    }
    else
    {
        Result("FAIL", "run", "Renown started a %s run, the suite asked for %s", mode, g_EntryMode);
    }
    if (TraceCount(g_TraceMap, "test_merc") == 0)
    {
        Result("WARN", "merc", "Renown never took the stand-in merc as a player; XP and hauls cannot be checked");
    }
    int failed = TraceCount(g_TraceMap, "wave_fail");
    if (IsGauntletEntry())
    {
        // The wipes the test made are the Gauntlet's failed waves.
        Result(failed == g_GauntletWipes ? "PASS" : "FAIL", "wave-failed", "Renown saw %d failed waves for %d wipes", failed, g_GauntletWipes);
    }
    else if (failed > 0)
    {
        Result("FAIL", "wave-failed", "Renown saw %d failed waves", failed);
    }

    // A whole Mission or AOT run ends won.
    if (!StrEqual(g_EntryMode, "expedition") && !capped && wavesRun >= maxWaves && wavesPassed == wavesRun && maxWaves > 0)
    {
        if (g_RunEndDetail[0] != '\0' && ReadTraceInt(g_RunEndDetail, "completed") == 1)
        {
            Result("PASS", "run-end", "Renown closed the run as won: %s", g_RunEndDetail);
        }
        else
        {
            Result("FAIL", "run-end", "every wave was cleared but Renown did not close the run as won (%s)", g_RunEndDetail[0] != '\0' ? g_RunEndDetail : "no run end");
        }
    }

    if (IsGauntletEntry())
    {
        FinishGauntletChecks();
    }
    else if (StrEqual(g_EntryMode, "expedition"))
    {
        FinishExpeditionChecks(wavesRun);
    }

    if (g_EntryMods[0] != '\0')
    {
        if (g_ModifierBits > 0)
        {
            Result("PASS", "modifiers", "Renown runs with modifiers %s (bits %d)", g_EntryMods, g_ModifierBits);
        }
        else
        {
            Result("FAIL", "modifiers", "asked for %s, Renown reports bits %d", g_EntryMods, g_ModifierBits);
        }
        if (StrContains(g_EntryMods, "low_gravity") != -1)
        {
            float gravity = FindConVar("sv_gravity").FloatValue;
            Result(gravity < 800.0 ? "PASS" : "FAIL", "low-gravity", "sv_gravity is %.0f", gravity);
        }
    }
    FinishHeadsEntry();
    // The queue leaves no trace for the next map.
    FinishQueueEntry();
    // Back to no modifiers and no objective for the next map.
    ServerCommand("sm_renown_test_modifiers none");
    g_EntryObjective[0] = '\0';
    ServerCommand("renown_objective auto");

    if (g_TraceNotes[0] != '\0')
    {
        Info("Renown notes: %s", g_TraceNotes);
    }
}

// aot.smx's own lines, counted with or without Renown loaded.
void FinishAotTraceChecks()
{
    int stuckRobots = TraceCount(g_TraceMap, "robot_stuck");
    if (stuckRobots > 0)
    {
        Result("WARN", "stuck-robots", "%d robots could not leave their spawn room and were removed after a minute; the map needs a robot spawn they fit through", stuckRobots);
    }
    // Giants aot.smx shrank to get them through a spawn room door (aot/fit.inc).
    int shrunk = TraceCount(g_TraceMap, "robot_fit");
    if (shrunk > 0)
    {
        Info("giant-fit: AOT shrank robots %d times to get them out of their spawn room; %d grew back outside it", shrunk, TraceCount(g_TraceMap, "robot_regrow"));
    }
}

void FinishExpeditionChecks(int wavesRun)
{
    // Extraction opens with the wave after every third clear.
    int every = FindConVar("renown_extraction_every").IntValue;
    if (FindConVar("renown_extraction").BoolValue && wavesRun > every)
    {
        int opened = TraceCount(g_TraceMap, "extraction_open");
        if (opened > 0)
        {
            Result("PASS", "extraction", "the Teleporter opened %d times", opened);
            int banked = TraceCount(g_TraceMap, "haul_bank");
            if (banked > 0)
            {
                Result("PASS", "haul", "the merc banked a haul %d times", banked);
            }
            else
            {
                Result("FAIL", "haul", "the merc stood on the Teleporter but banked no haul");
            }
        }
        else
        {
            Result("FAIL", "extraction", "%d waves run, the Teleporter never opened%s", wavesRun, TraceCount(g_TraceMap, "extraction_none") > 0 ? " (no safe ground)" : "");
        }
    }

    // A Halloween boss comes with the wave after every fourth clear.
    int bossEvery = FindConVar("renown_bosses_every").IntValue;
    if (FindConVar("renown_bosses").BoolValue && wavesRun > bossEvery)
    {
        int spawned = TraceCount(g_TraceMap, "boss_spawn");
        if (spawned == 0)
        {
            Result("FAIL", "boss", "%d waves run, no Halloween boss came%s", wavesRun, TraceCount(g_TraceMap, "boss_pending") > 0 ? " (one was due but found no spot)" : "");
        }
        else if (TraceCount(g_TraceMap, "boss_down") > 0)
        {
            Result("PASS", "boss", "a Halloween boss came and the merc took it down");
        }
        else
        {
            Result("FAIL", "boss", "a Halloween boss came but was not taken down (escaped %d)", TraceCount(g_TraceMap, "boss_escape"));
        }
    }

    // The Courier walks every third wave when the server can plan a route.
    if (FindConVar("renown_escort").BoolValue && wavesRun >= FindConVar("renown_escort_every").IntValue)
    {
        if (TraceCount(g_TraceMap, "escort_start") > 0)
        {
            if (TraceCount(g_TraceMap, "escort_done") > 0)
            {
                Result("PASS", "escort", "the Courier set off and was delivered");
            }
            else if (TraceCount(g_TraceMap, "escort_fail") > 0)
            {
                Result("FAIL", "escort", "the Courier set off and was lost");
            }
            else
            {
                Result("WARN", "escort", "the Courier set off but had not arrived when the waves ran out");
            }
        }
        else if (TraceCount(g_TraceMap, "escort_off") > 0)
        {
            Result("WARN", "escort", "Renown kept the escort off on this server (no navigation mesh or switched off)");
        }
        else
        {
            Result("FAIL", "escort", "an escort was due and none set off");
        }
    }
}
