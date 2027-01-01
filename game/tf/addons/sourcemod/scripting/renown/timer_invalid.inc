#if defined _RENOWN_TIMER_INVALID_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_INVALID_INCLUDED

// Timed runs that do not count (renowntf/renown#330). A cheat does not stop
// the timer: the run is saved with the first reason and the wave it happened
// in, wave 0 for setup before the first wave, and stays invalid to its end.
// The reasons are the ids of packages/game-data/src/timer-invalid.ts.
//
// What is seen:
// - sv_cheats and host_timescale (timer.inc) and jumped waves (timer_run.inc).
// - SourceMod's own admin commands, through OnLogAction. SourceMod writes that
//   line only once the command did something, whoever ran it: chat, a menu,
//   the console or a vote.
// - Commands of other plugins, by name (g_RenownCheatCommands), with the
//   caller's access and target checked. A cash command counts only when
//   somebody's cash changed. Cash TF2 or Renown gives is never a cheat.
// - Renown's own boss command (bosses_book.inc). Raids, escorts and side
//   quests are Expedition only, which is not timed.
// Included from timer.inc.

#define RENOWN_INVALID_REASON_LENGTH 16

// Commands of other plugins: the name, the reason, and when it did something.
// "cash": somebody's cash changed. "target": it was given a player, or
// nothing, which is whoever typed it. "args": it was given anything.
// "bare": always. "restart": the wave was lost right after it.
char g_RenownCheatCommands[][][] =
{
    { "sm_setcash", "cash", "cash" },
    { "sm_addcash", "cash", "cash" },
    { "sm_givecash", "cash", "cash" },
    { "sm_removecash", "cash", "cash" },
    { "sm_cash", "cash", "cash" },
    { "sm_setmoney", "cash", "cash" },
    { "sm_addmoney", "cash", "cash" },
    { "sm_givemoney", "cash", "cash" },
    { "sm_money", "cash", "cash" },
    { "sm_setcurrency", "cash", "cash" },
    { "sm_addcurrency", "cash", "cash" },
    { "sm_god", "god", "target" },
    { "sm_godmode", "god", "target" },
    { "sm_buddha", "god", "target" },
    { "sm_fly", "noclip", "target" },
    { "sm_teleport", "teleport", "target" },
    { "sm_tele", "teleport", "target" },
    { "sm_tp", "teleport", "target" },
    { "sm_goto", "teleport", "target" },
    { "sm_bring", "teleport", "target" },
    { "sm_send", "teleport", "target" },
    { "sm_respawn", "respawn", "target" },
    { "sm_giveweapon", "spawned", "target" },
    { "sm_giveitem", "spawned", "target" },
    { "sm_give", "spawned", "target" },
    { "sm_gw", "spawned", "target" },
    { "sm_spawnboss", "spawned", "args" },
    { "sm_spawntank", "spawned", "bare" },
    { "sm_horseman", "spawned", "bare" },
    { "sm_monoculus", "spawned", "bare" },
    { "sm_merasmus", "spawned", "bare" },
    { "sm_sethealth", "command", "target" },
    { "sm_hp", "command", "target" },
    { "sm_addcond", "command", "target" },
    { "sm_removecond", "command", "target" },
    { "sm_uber", "command", "target" },
    { "sm_kritz", "command", "target" },
    { "sm_crits", "command", "target" },
    { "sm_regen", "command", "target" },
    { "sm_regenerate", "command", "target" },
    { "sm_powerplay", "command", "target" },
    { "sm_stun", "command", "target" },
    { "sm_setclass", "command", "target" },
    { "sm_setspeed", "command", "target" },
    // Attack on Teufort: fails the running wave, which takes its try off the clock.
    { "sm_aot_restart_wave", "command", "restart" }
};

// What SourceMod's own commands write once they ran, without the quoted parts
// (names and values), and the reason each gives. Beacon, blind, drug, rename,
// kicks and map changes do not change the fight.
char g_RenownCheatActions[][][] =
{
    { "toggled noclip on", "noclip" },
    { "set gravity on", "command" },
    { "ignited", "command" },
    { "froze", "command" },
    { "slapped", "command" },
    { "slayed", "command" },
    { "set a TimeBomb on", "command" },
    { "set a FireBomb on", "command" },
    { "set a FreezeBomb on", "command" },
    { "Changing gravity to", "command" },
    { "Changing friendly fire to", "command" },
    { "Vote burn successful", "command" },
    { "Vote slay successful", "command" }
};

// Server variables and console commands that change the fight, by how their
// names start. sv_cheats and host_timescale have their own reasons.
char g_RenownCheatNames[][] =
{
    "tf_", "mp_", "sv_gravity", "sv_friction", "sv_accelerate", "sv_airaccelerate", "sv_maxspeed", "sv_stopspeed",
    "phys_", "ent_", "bot_", "nb_", "sm_redbots_", "renown_robot_scale", "renown_blitz_cash", "renown_bot_cash",
    "renown_bosses", "renown_revive_", "renown_random_spawns", "renown_spell_"
};

// ... and names among them that only show or say something.
char g_RenownHarmlessNames[][] =
{
    "tf_mm_", "tf_gc_", "tf_server_identity", "tf_birthday", "tf_voting", "tf_spec_", "tf_allow_player_name",
    "mp_logdetail", "mp_tournament", "mp_chattime", "mp_showroundtransitions", "mp_fadetoblack", "mp_forcecamera", "mp_timelimit", "mp_idle"
};

// The run's reason, empty while it counts, and the wave it happened in.
char g_TimerInvalid[RENOWN_INVALID_REASON_LENGTH];
int g_TimerInvalidWave;
// What happened in this setup with no wave of a run played yet, for the run
// that starts next. A mission reset takes it away.
char g_TimerSetupInvalid[RENOWN_INVALID_REASON_LENGTH];
// The reason the last finished run was sent with, for its answer.
char g_TimerFinishedInvalid[RENOWN_INVALID_REASON_LENGTH];
int g_TimerCashBefore[MAXPLAYERS + 1];
// When staff last asked for the running wave to start again.
float g_TimerRestartAskedAt = -1.0;
#define RENOWN_TIMER_RESTART_SECONDS 1.0

void InitRenownTimerInvalid()
{
    for (int index = 0; index < sizeof(g_RenownCheatCommands); index++)
    {
        AddCommandListener(Listener_RenownCheatCommand, g_RenownCheatCommands[index][0]);
    }
}

// Whether the run being played, or the one that just ended, does not count:
// no star XP, no stars, no board row (wave_pars.inc, leaderboards.inc), no
// finished mission (wave_credit.inc), and the API hears it (sync_payload.inc).
bool IsRenownRunInvalid()
{
    return g_TimerInvalid[0] != '\0';
}

// Whether the run that the setup before the first wave leads to will not
// count. g_TimerInvalid is still the mark of the run before it.
bool IsRenownSetupRunInvalid()
{
    if (g_TimerLive && g_TimerSplitCount == 0)
    {
        // The first wave was lost: the same run starts it again.
        return IsRenownRunInvalid();
    }
    return g_TimerSetupInvalid[0] != '\0' || RenownCheatsWereOn() || (g_CvarTimerTimescale != null && g_CvarTimerTimescale.FloatValue != 1.0);
}

// A new run starts. Not at the map end: the run's last sync still tells.
void ClearRenownRunMark()
{
    g_TimerInvalid[0] = '\0';
    g_TimerInvalidWave = 0;
}

// The map ends, and with it the setup of the run that never started.
void ClearRenownSetupMark()
{
    g_TimerSetupInvalid[0] = '\0';
    g_TimerRestartAskedAt = -1.0;
}

// A wave of the run was lost. The command only fails a wave on a map of its
// own plugin, a frame later, so the loss is what shows that it ran.
void CheckRenownStaffRestart()
{
    if (g_TimerRestartAskedAt >= 0.0 && GetGameTime() - g_TimerRestartAskedAt <= RENOWN_TIMER_RESTART_SECONDS)
    {
        MarkRenownRunInvalid("command", "sm_aot_restart_wave");
    }
    g_TimerRestartAskedAt = -1.0;
}

// The words of a reason, as the site writes them.
void GetRenownInvalidLabel(const char[] reason, char[] buffer, int maxlen)
{
    if (StrEqual(reason, "cheats")) strcopy(buffer, maxlen, "Cheats were on");
    else if (StrEqual(reason, "speed")) strcopy(buffer, maxlen, "Game speed changed");
    else if (StrEqual(reason, "cash")) strcopy(buffer, maxlen, "Cash set by command");
    else if (StrEqual(reason, "skipped")) strcopy(buffer, maxlen, "Waves skipped");
    else if (StrEqual(reason, "god")) strcopy(buffer, maxlen, "God mode");
    else if (StrEqual(reason, "noclip")) strcopy(buffer, maxlen, "Noclip");
    else if (StrEqual(reason, "teleport")) strcopy(buffer, maxlen, "Teleport");
    else if (StrEqual(reason, "respawn")) strcopy(buffer, maxlen, "Respawn by command");
    else if (StrEqual(reason, "spawned")) strcopy(buffer, maxlen, "Spawned by command");
    else strcopy(buffer, maxlen, "Admin command");
}

// A cheat was used. `what` is the command or variable, for the log only. The
// first reason stays, and is told once.
void MarkRenownRunInvalid(const char[] reason, const char[] what)
{
    if (g_CvarTimer == null || !g_CvarTimer.BoolValue)
    {
        return;
    }
    char track[16];
    // A Gauntlet has no timer, but its board has the same rule (#694).
    bool gauntlet = IsRenownGauntletRun();
    bool live = g_TimerLive || (gauntlet && IsRenownGauntletSquadLocked());
    if (!live && (IsRenownMvmWaveRunning() || (!gauntlet && !ResolveRenownTimerTrack(track, sizeof(track)))))
    {
        // No ranked run here, and none that this setup leads to.
        return;
    }
    bool first = false;
    if (live)
    {
        if (g_TimerInvalid[0] == '\0')
        {
            strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), reason);
            g_TimerInvalidWave = g_TimerLive ? g_TimerStartWave + g_TimerSplitCount : GetRenownGauntletWave();
            first = true;
        }
    }
    if (!live || (g_TimerLive && !g_TimerWaveRunning))
    {
        // Also kept for a live run between waves: a mission reset that goes
        // back to wave 1 starts another run in this same setup.
        if (g_TimerSetupInvalid[0] == '\0')
        {
            strcopy(g_TimerSetupInvalid, sizeof(g_TimerSetupInvalid), reason);
            first = first || !live;
        }
    }
    if (!first)
    {
        return;
    }
    TellRenownRunInvalid(reason, what, live ? g_TimerInvalidWave : 0);
}

void TellRenownRunInvalid(const char[] reason, const char[] what, int wave)
{
    char label[32];
    GetRenownInvalidLabel(reason, label, sizeof(label));
    LogMessage("timer: run invalid, %s (%s), wave %d", reason, what, wave);
    RenownChatAll("{error}This run is invalid:{reset} %s. It is saved, but does not count", label);
}

// The first wave of a route starts: what happened in its setup is its mark.
void TakeRenownSetupInvalid()
{
    strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), g_TimerSetupInvalid);
    g_TimerInvalidWave = 0;
    g_TimerSetupInvalid[0] = '\0';
}

// A Gauntlet's squad is locked, so its run starts here (gauntlet_squad.inc).
void TakeRenownGauntletInvalid()
{
    if (g_CvarTimer == null || !g_CvarTimer.BoolValue)
    {
        return;
    }
    TakeRenownSetupInvalid();
    CheckRenownInvalidAtStart();
}

// Progress stays paused after cheats go off, until the next map
// (cheats_guard.inc), and so do timed runs.
bool RenownCheatsWereOn()
{
    return (g_CvarTimerCheats != null && g_CvarTimerCheats.BoolValue) || IsRenownProgressPaused(0);
}

// Cheats or another game speed that were there before the run.
void CheckRenownInvalidAtStart()
{
    if (g_TimerInvalid[0] != '\0')
    {
        return;
    }
    if (RenownCheatsWereOn())
    {
        strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), "cheats");
        TellRenownRunInvalid(g_TimerInvalid, "sv_cheats", 0);
    }
    else if (g_CvarTimerTimescale != null && g_CvarTimerTimescale.FloatValue != 1.0)
    {
        strcopy(g_TimerInvalid, sizeof(g_TimerInvalid), "speed");
        TellRenownRunInvalid(g_TimerInvalid, "host_timescale", 0);
    }
}

// TF2 stands at a later wave than the run's next one: the mission was not
// reset, somebody jumped ahead.
bool IsRenownTimerJumpAhead()
{
    return ReadRenownMvmCurrentWave() > g_TimerStartWave + g_TimerSplitCount;
}

// The mission jumped ahead to `wave`. The waves in between get a split of no
// time at all, so the run still has one split a wave.
bool SkipRenownTimerWavesTo(int wave)
{
    int missing = wave - (g_TimerStartWave + g_TimerSplitCount);
    if (missing <= 0 || g_TimerSplitCount + missing >= RENOWN_TIMER_MAX_SPLITS)
    {
        return false;
    }
    char what[32];
    FormatEx(what, sizeof(what), "jump to wave %d", wave);
    MarkRenownRunInvalid("skipped", what);
    int now = g_TimerWaveRunning ? SampleRenownTimerMs() : g_TimerElapsedMs;
    for (int index = 0; index < missing; index++)
    {
        g_TimerSplits[g_TimerSplitCount++] = now;
    }
    g_TimerWaveRunning = false;
    return true;
}

// ---- What counts as a cheat ------------------------------------------------

bool RenownNameStartsWithAny(const char[] name, const char[][] starts, int count)
{
    for (int index = 0; index < count; index++)
    {
        if (StrContains(name, starts[index], false) == 0)
        {
            return true;
        }
    }
    return false;
}

bool RenownNameChangesFight(const char[] name)
{
    return RenownNameStartsWithAny(name, g_RenownCheatNames, sizeof(g_RenownCheatNames))
        && !RenownNameStartsWithAny(name, g_RenownHarmlessNames, sizeof(g_RenownHarmlessNames));
}

// The reason a SourceMod log line gives, or false. Quoted parts are player
// names and values, and never decide it.
bool GetRenownLogActionReason(const char[] message, char[] reason, int maxlen, char[] what, int whatMax)
{
    char plain[256];
    int length = 0;
    bool quoted = false;
    for (int index = 0; message[index] != '\0' && length < sizeof(plain) - 1; index++)
    {
        if (message[index] == '"')
        {
            quoted = !quoted;
        }
        else if (!quoted)
        {
            plain[length++] = message[index];
        }
    }
    plain[length] = '\0';
    TrimString(plain);

    bool changed = StrContains(plain, "changed cvar") == 0 || StrContains(plain, "reset cvar") == 0;
    if (changed || StrContains(plain, "console command") == 0)
    {
        int at = StrContains(message, changed ? "(cvar \"" : "(cmdline \"");
        if (at == -1)
        {
            return false;
        }
        char name[64];
        at += changed ? 7 : 10;
        int end = 0;
        while (end < sizeof(name) - 1 && message[at + end] > ' ' && message[at + end] != '"')
        {
            name[end] = message[at + end];
            end++;
        }
        name[end] = '\0';
        if (!RenownNameChangesFight(name))
        {
            return false;
        }
        strcopy(reason, maxlen, "command");
        strcopy(what, whatMax, name);
        return true;
    }
    for (int index = 0; index < sizeof(g_RenownCheatActions); index++)
    {
        if (StrContains(plain, g_RenownCheatActions[index][0]) == 0)
        {
            strcopy(reason, maxlen, g_RenownCheatActions[index][1]);
            strcopy(what, whatMax, g_RenownCheatActions[index][0]);
            return true;
        }
    }
    return false;
}

public Action OnLogAction(Handle source, Identity ident, int client, int target, const char[] message)
{
    char reason[RENOWN_INVALID_REASON_LENGTH], what[64];
    if (GetRenownLogActionReason(message, reason, sizeof(reason), what, sizeof(what)))
    {
        MarkRenownRunInvalid(reason, what);
    }
    return Plugin_Continue;
}

int FindRenownCheatCommand(const char[] command)
{
    for (int index = 0; index < sizeof(g_RenownCheatCommands); index++)
    {
        if (StrEqual(g_RenownCheatCommands[index][0], command, false))
        {
            return index;
        }
    }
    return -1;
}

// Whether the command does something: its plugin is here, the caller may use
// it, and it was given what it needs. `access` and `targets` are looked up by
// the listener.
bool RenownCheatCommandRuns(const char[] rule, bool exists, bool access, int client, int args, int targets)
{
    if (!exists || !access)
    {
        return false;
    }
    if (args < 1)
    {
        return StrEqual(rule, "bare") || StrEqual(rule, "restart") || (StrEqual(rule, "target") && client > 0);
    }
    return !StrEqual(rule, "target") || targets > 0;
}

int CountRenownCommandTargets(int client)
{
    char pattern[MAX_NAME_LENGTH], name[MAX_TARGET_LENGTH];
    int targets[MAXPLAYERS];
    bool translated;
    GetCmdArg(1, pattern, sizeof(pattern));
    return ProcessTargetString(pattern, client, targets, sizeof(targets), 0, name, sizeof(name), translated);
}

public Action Listener_RenownCheatCommand(int client, const char[] command, int argc)
{
    int index = FindRenownCheatCommand(command);
    if (index == -1 || (client > 0 && !IsClientInGame(client)))
    {
        return Plugin_Continue;
    }
    bool target = StrEqual(g_RenownCheatCommands[index][2], "target");
    bool exists = CommandExists(command);
    bool access = client == 0 || CheckCommandAccess(client, command, ADMFLAG_GENERIC);
    int targets = argc >= 1 && target ? CountRenownCommandTargets(client) : 0;
    if (!RenownCheatCommandRuns(g_RenownCheatCommands[index][2], exists, access, client, argc, targets))
    {
        return Plugin_Continue;
    }
    if (StrEqual(g_RenownCheatCommands[index][2], "restart"))
    {
        g_TimerRestartAskedAt = GetGameTime();
        return Plugin_Continue;
    }
    if (!StrEqual(g_RenownCheatCommands[index][2], "cash"))
    {
        MarkRenownRunInvalid(g_RenownCheatCommands[index][1], g_RenownCheatCommands[index][0]);
        return Plugin_Continue;
    }
    // The command itself runs after this: look at everyone's cash again then.
    for (int merc = 1; merc <= MaxClients; merc++)
    {
        g_TimerCashBefore[merc] = ReadRenownMercCash(merc);
    }
    RequestFrame(Frame_RenownCashCommand, index);
    return Plugin_Continue;
}

int ReadRenownMercCash(int client)
{
    return IsClientInGame(client) ? GetEntProp(client, Prop_Send, "m_nCurrency") : -1;
}

public void Frame_RenownCashCommand(any index)
{
    for (int merc = 1; merc <= MaxClients; merc++)
    {
        int cash = ReadRenownMercCash(merc);
        if (cash != -1 && g_TimerCashBefore[merc] != -1 && cash != g_TimerCashBefore[merc])
        {
            MarkRenownRunInvalid(g_RenownCheatCommands[index][1], g_RenownCheatCommands[index][0]);
            return;
        }
    }
}
