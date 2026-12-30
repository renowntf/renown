#if defined _RENOWN_PLAYLIST_APPLY_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_APPLY_INCLUDED

// Playlists: applying an answer at map start, and the Blitz late-wave jump.
// Included from playlist.inc.

// ---- Applying an answer at map start --------------------------------------

void ApplyRenownPlaylistMapStart(RenownPlaylistSnapshot snapshot)
{
    g_Playlist = snapshot;
    g_PlaylistActive = true;
    g_PlaylistExpiryChecked = false;

    // "rift" is Missions rules. On a non-MvM map those run as the AOT route.
    RenownMode desired = snapshot.expedition ? Mode_Expedition : (IsMvMMap() ? Mode_Rift : Mode_Aot);
    bool modeChanged = g_Mode != desired;
    if (modeChanged)
    {
        SetMode(desired);
    }
    if (IsRenownAotMap() && !g_RenownAotRuntime)
    {
        StartRenownAotRuntime();
    }

    bool popfileChanged = ApplyRenownPlaylistPopfile(snapshot.popfile, RenownBotsLevel(snapshot.modifierBits));
    // Players read the robot count the mission really has.
    snapshot.modifierBits = RenownBitsWithLoadedBots(snapshot.modifierBits);
    g_Playlist.modifierBits = snapshot.modifierBits;
    SetRenownModifiers(snapshot.modifierBits, snapshot.xpMultiplier);
    // The objective is known now: a Gauntlet takes its squad size and name
    // (exp_public.inc).
    ApplyMvMPlayerLimits();

    g_RunStartWave = (!snapshot.expedition && snapshot.startWave > 1 && IsRenownMvmRuntime()) ? snapshot.startWave : 1;
    if ((modeChanged || popfileChanged) && !IsRenownMvmWaveRunning())
    {
        // The run was set up at map start for the old mode or mission.
        StartRenownRun();
    }
    g_PlaylistJumpAttempts = 0;
    g_PlaylistNextJumpAt = 0.0;
    if (g_RunStartWave > 1)
    {
        // Give a freshly loaded popfile a moment to build its waves.
        CreateTimer(popfileChanged ? 4.0 : 2.0, Timer_RenownPlaylistJump, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);
    }
    // The mode or mission may have changed which auto ready rule applies.
    QueueRenownAutoReadyAll();

    PrepareRenownPlaylistNextMap(snapshot);
    g_PlaylistPendingMap[0] = '\0';
    g_PlaylistPendingPopfile[0] = '\0';
    g_PlaylistPendingAotSide[0] = '\0';
    CheckRenownAotAnswerSide(snapshot.aotSide);

    char modifiers[192], multiplier[16];
    FormatRenownModifierList(snapshot.modifierBits, modifiers, sizeof(modifiers));
    FormatRenownMultiplier(snapshot.xpMultiplier, multiplier, sizeof(multiplier));
    LogMessage("Renown playlist %s on %s: %s, objective %s, popfile %s, start wave %d, %s, XP x%s, %s, next %s",
        g_RenownPlaylistIds[snapshot.playlist], g_CurrentMap, GetModeDisplayName(), g_RenownObjectiveIds[view_as<RenownObjective>(snapshot.objective)],
        snapshot.popfile[0] != '\0' ? snapshot.popfile : "(map default)", g_RunStartWave, modifiers, multiplier,
        snapshot.inWindow ? "in window" : "out of window", snapshot.nextMap[0] != '\0' ? snapshot.nextMap : "(none)");

    if (snapshot.inWindow)
    {
        g_PlaylistBlindChanges = 0;
        g_PlaylistBlindWarned = false;
        g_PlaylistOutOfWindow = false;
    }
    else
    {
        // The rotation moved on. An empty server follows it right away; a
        // server with players finishes the run first.
        g_PlaylistOutOfWindow = true;
        if (CountRenownPlaylistHumans() == 0)
        {
            BeginRenownPlaylistRotation(Rotation_Empty, false);
        }
    }

    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) >= view_as<int>(TFTeam_Red))
        {
            QueueRenownPlaylistNotice(client);
        }
    }
}

// `bots` is the Bot Multiplier's level, 1 without one (bot_multiplier.inc).
bool ApplyRenownPlaylistPopfile(const char[] popfile, int bots = 1)
{
    int loadedBots = IsRenownMvmRuntime() ? GetRenownLoadedBots() : 1;
    g_RenownBotsRun = loadedBots;
    if (popfile[0] == '\0' || !IsRenownMvmRuntime())
    {
        return false;
    }
    char current[RENOWN_MAX_RUN_MISSION];
    ReadRenownMvmPopfile(current, sizeof(current));
    // The file behind the mission: the one the config names, its own, or the
    // template every AOT map shares.
    char loadName[RENOWN_MAX_RUN_MISSION];
    GetRenownMissionFile(popfile, loadName, sizeof(loadName));
    if (StrEqual(loadName, popfile, false))
    {
        AOT_GetPopfileLoadName(g_CurrentMap, popfile, loadName, sizeof(loadName));
    }
    // A plain Expedition on an MvM map runs the Full Roster in its place
    // (exp_roster.inc), a Gauntlet its generated mission
    // (gauntlet_mission.inc), under this mission's name.
    char roster[RENOWN_MAX_RUN_MISSION];
    if (PrepareRenownRoster(popfile, loadName, roster, sizeof(roster)) || PrepareRenownGauntletMission(popfile, roster, sizeof(roster)))
    {
        strcopy(loadName, sizeof(loadName), roster);
    }
    bool same = StrEqual(current, loadName, false) || (roster[0] == '\0' && StrEqual(current, popfile, false));
    int level = PrepareRenownBots(loadName, sizeof(loadName), bots, same, loadedBots);
    if (same && level == loadedBots)
    {
        return false;
    }
    // A missing #base file crashes the server on the next round start.
    if (!AOT_ArePopfileBasesPresent(loadName))
    {
        LogError("Renown playlist keeps %s: population %s is incomplete", current, popfile);
        return false;
    }
    if (g_RenownAotRuntime)
    {
        // aot.smx puts the new mission's spawn points on the map first (TF2
        // looks them up while it reads the mission), then loads it.
        if (!LoadRenownAotMission(popfile))
        {
            LogError("Renown playlist keeps %s: AOT did not load %s", current, popfile);
            return false;
        }
        strcopy(g_RenownAotPopfile, sizeof(g_RenownAotPopfile), popfile);
    }
    else
    {
        ServerCommand("tf_mvm_popfile %s", loadName);
    }
    g_RenownBotsRun = level;
    char configuredMission[RENOWN_MAX_RUN_MISSION];
    GetConVarString(g_CvarMissionId, configuredMission, sizeof(configuredMission));
    if (StrEqual(configuredMission, "auto", false) || configuredMission[0] == '\0')
    {
        strcopy(g_CurrentMission, sizeof(g_CurrentMission), popfile);
        SanitizeRunIdentifier(g_CurrentMission, sizeof(g_CurrentMission));
    }
    LogMessage("Renown playlist loads popfile %s on %s as %s (was %s)", popfile, g_CurrentMap, loadName, current[0] != '\0' ? current : "unknown");
    return true;
}

// ---- Blitz: start at a late wave -------------------------------------------

public Action Timer_RenownPlaylistJump(Handle timer, any serial)
{
    if (serial == g_PlaylistSerial)
    {
        TryRenownPlaylistStartWaveJump();
    }
    return Plugin_Stop;
}

// Safe to call often: it does nothing once the mission is at or past the
// start wave, while a wave is running, or within 10 seconds of a try.
void TryRenownPlaylistStartWaveJump()
{
    if (!g_PlaylistActive || g_RunStartWave <= 1 || g_Mode == Mode_Expedition || !IsRenownMvmRuntime())
    {
        return;
    }
    int current = ReadRenownMvmCurrentWave();
    if (current < 1)
    {
        // The objective resource is not ready yet; a later call retries.
        return;
    }
    int target = g_RunStartWave;
    int total = ReadRenownMvmTotalWaves();
    if (total > 0 && target > total)
    {
        target = total;
    }
    if (current >= target)
    {
        // The mission is there. A restart by vote puts it back to wave 1, and
        // that jump gets its own tries.
        g_PlaylistJumpAttempts = 0;
        return;
    }
    if (IsRenownMvmWaveRunning())
    {
        return;
    }
    float now = GetEngineTime();
    if (now < g_PlaylistNextJumpAt)
    {
        return;
    }
    if (g_PlaylistJumpAttempts >= RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS)
    {
        if (g_PlaylistJumpAttempts == RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS)
        {
            g_PlaylistJumpAttempts++;
            LogError("Renown could not move %s to wave %d after %d tries (still on wave %d); the run starts where TF2 left it", g_CurrentMap, target, RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS, current);
        }
        return;
    }
    g_PlaylistJumpAttempts++;
    g_PlaylistNextJumpAt = now + 10.0;
    // tf_mvm_jump_to_wave <1-based wave> <clean money percent>: the second
    // value credits that share of every skipped wave's currency, so 1.0 gives
    // the cash a team would have after collecting everything.
    char arguments[32];
    FormatEx(arguments, sizeof(arguments), "%d %.2f", target, GetConVarFloat(g_CvarBlitzCashPercent));
    if (RunRenownCheatCommand("tf_mvm_jump_to_wave", arguments))
    {
        LogMessage("Renown playlist moved %s from wave %d to wave %d", g_CurrentMap, current, target);
    }
}

// Runs a cheat-flagged server command without turning sv_cheats on: the flag
// is removed for this one command and put back right after.
bool RunRenownCheatCommand(const char[] command, const char[] arguments)
{
    int flags = GetCommandFlags(command);
    if (flags == INVALID_FCVAR_FLAGS)
    {
        LogError("Renown needs the %s command, which this server does not have", command);
        return false;
    }
    SetCommandFlags(command, flags & ~FCVAR_CHEAT);
    ServerCommand("%s %s", command, arguments);
    ServerExecute();
    SetCommandFlags(command, flags);
    return true;
}

// A map start answer can change the mode, the mission and the wave, so it is
// too late once mercs are here and a wave was played or runs (#515).
// g_RunBestWave cannot say so: it is 1 from the run's start, on every map start.
bool IsRenownPlaylistAnswerLate(int humans, bool waveRunning)
{
    return humans > 0 && (GetRenownRunWaveBegun() > 0 || waveRunning);
}
