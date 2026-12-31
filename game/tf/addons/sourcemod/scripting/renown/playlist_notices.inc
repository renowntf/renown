#if defined _RENOWN_PLAYLIST_NOTICES_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_NOTICES_INCLUDED

// Playlists: telling players, and the playlist commands.
// Included from playlist.inc.

// ---- Telling players -----------------------------------------------------------

void QueueRenownPlaylistNotice(int client)
{
    if (!g_PlaylistActive || !IsRenownPlayer(client) || GetClientTeam(client) < view_as<int>(TFTeam_Red))
    {
        return;
    }
    int userId = GetClientUserId(client);
    if (g_PlaylistNoticeUserId[client] == userId)
    {
        return;
    }
    g_PlaylistNoticeUserId[client] = userId;
    CreateTimer(RENOWN_PLAYLIST_NOTICE_DELAY, Timer_RenownPlaylistNotice, userId, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownPlaylistNotice(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0 && g_PlaylistActive && IsRenownPlayer(client))
    {
        PrintRenownPlaylistSummary(client, false);
    }
    return Plugin_Stop;
}

void GetRenownPlaylistCurrentLabel(char[] buffer, int maxlen)
{
    char title[RENOWN_PLAYLIST_TITLE_LENGTH];
    strcopy(title, sizeof(title), g_Playlist.title[0] != '\0' ? g_Playlist.title : g_CurrentMap);
    FormatRenownPlaylistLabel(buffer, maxlen, title, g_Mode == Mode_Expedition, GetRenownRunObjective(), g_RunStartWave);
}

// The pure rule: only a plain Expedition is called one. Raid, Escort,
// Gauntlet, Civilian and Fort run on Expedition rules, but the line already
// starts with their own name.
void FormatRenownPlaylistLabel(char[] buffer, int maxlen, const char[] title, bool expedition, RenownObjective objective, int startWave)
{
    if (expedition && objective == RenownObjective_None)
    {
        FormatEx(buffer, maxlen, "endless Expedition on %s", title);
    }
    else if (!expedition && startWave > 1)
    {
        FormatEx(buffer, maxlen, "%s from wave %d", title, startWave);
    }
    else
    {
        strcopy(buffer, maxlen, title);
    }
}

// The full picture. asCommand answers like a command (console gets plain
// text); otherwise it is a chat notice.
void PrintRenownPlaylistSummary(int client, bool asCommand)
{
    int configured = GetConfiguredRenownPlaylist();
    if (configured < 0)
    {
        RenownSay(client, asCommand, "No playlist: {value}%s{reset} on %s", GetModeDisplayName(), g_CurrentMap);
        return;
    }
    if (!g_PlaylistActive)
    {
        RenownSay(client, asCommand, "{error}Schedule offline:{reset} plain %s rules", GetModeDisplayName());
        return;
    }
    char current[192];
    GetRenownPlaylistCurrentLabel(current, sizeof(current));
    RenownSay(client, asCommand, "{value}%s{reset}: %s", g_RenownPlaylistLabels[g_Playlist.playlist], current);
    bool anyModifier = false;
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        if (RenownModifierActive(view_as<RenownModifier>(index)))
        {
            anyModifier = true;
            RenownSay(client, asCommand, "{value}%s{reset}: %s", g_RenownModifierLabels[index], g_RenownModifierDescriptions[index]);
        }
    }
    if (!SayRenownBotsLine(client, asCommand) && !anyModifier && asCommand)
    {
        RenownSay(client, asCommand, "No modifiers this window");
    }
    if (g_RenownPlaylistXpMultiplier != 1.0)
    {
        char multiplier[16];
        FormatRenownMultiplier(g_RenownPlaylistXpMultiplier, multiplier, sizeof(multiplier));
        RenownSay(client, asCommand, "Credits earn {xp}%sx{reset} Renown XP here", multiplier);
    }
    if (asCommand && g_Playlist.windowEndsAt > 0)
    {
        int left = g_Playlist.windowEndsAt - GetTime();
        if (left > 0)
        {
            char duration[32];
            FormatRenownDuration(left, duration, sizeof(duration));
            RenownSay(client, asCommand, "Window ends in {value}%s{reset}", duration);
        }
        else
        {
            RenownSay(client, asCommand, "Window ended, loading the next one");
        }
    }
    if (g_PlaylistOutOfWindow)
    {
        RenownSay(client, asCommand, "After this run: {value}%s{reset} on %s", g_Playlist.nextTitle, g_Playlist.nextMap);
    }
    else if (g_Playlist.nextMap[0] != '\0')
    {
        if (asCommand)
        {
            RenownSay(client, asCommand, "Next: {value}%s{reset} on %s", g_Playlist.nextTitle, g_Playlist.nextMap);
        }
        else
        {
            RenownSay(client, asCommand, "Next: {value}%s{reset}, {cmd}!playlist{reset} for more", g_Playlist.nextTitle);
        }
    }
}

// The wave line names what comes next, but not while the last run can still
// be rated: next to the rating menu it read as part of the question
// (ratings.inc).
bool RenownWaveLineNamesNext()
{
    return g_Playlist.nextMap[0] != '\0' && !IsRenownRatingOpen();
}

// One line at the start of every wave.
void AnnounceRenownPlaylistWave()
{
    if (!g_PlaylistActive)
    {
        return;
    }
    char modifiers[192];
    FormatRenownModifierList(g_RenownModifierBits, modifiers, sizeof(modifiers));
    if (!RenownWaveLineNamesNext())
    {
        RenownChatAll("{value}%s{reset} | %s", g_RenownPlaylistLabels[g_Playlist.playlist], modifiers);
    }
    else if (g_PlaylistOutOfWindow)
    {
        RenownChatAll("%s | Last run, then {value}%s{reset}", modifiers, g_Playlist.nextTitle);
    }
    else
    {
        RenownChatAll("%s | Next: {value}%s{reset}", modifiers, g_Playlist.nextTitle);
    }
}

// ---- Commands ----------------------------------------------------------------

// In game !playlist opens the same Playlist screen as !renown > Playlist;
// the server console and RCON still get the text summary.
public Action CommandRenownPlaylistInfo(int client, int args)
{
    if (IsRenownPlayer(client))
    {
        ShowRenownPlaylistPanel(client);
        return Plugin_Handled;
    }
    PrintRenownPlaylistSummary(client, true);
    return Plugin_Handled;
}

// Switches the playlist until the server restarts, as sm_renown_playlist
// does, and drops anything in flight for the old one, including a scheduled
// map change.
void SetRenownPlaylistOverride(const char[] id)
{
    HoldRenownPlaylistOverride(id);
    g_PlaylistSerial++;
    g_PlaylistRotationStage = Rotation_Idle;
    g_PlaylistBlindChanges = 0;
    g_PlaylistBlindWarned = false;
    g_PlaylistFailureLogged = false;
    SetConVarString(g_CvarPlaylist, id);
    // Tags, Game column and name show the new type at once (server_browser.inc).
    ApplyRenownServerBrowser();
}

// The queue took this empty server over for another playlist: switch to it
// and load the mission it ordered (the next answer names it). Attack on
// Teufort goes through SwitchRenownServerType (server_pool.inc).
bool SwitchRenownPlaylistForQueue(const char[] id)
{
    int playlist = FindRenownPlaylist(id);
    if (playlist == -1 || playlist == GetConfiguredRenownPlaylist())
    {
        return false;
    }
    SetRenownPlaylistOverride(g_RenownPlaylistIds[playlist]);
    // The queue took over: an admin's hold is gone (#151).
    SetRenownModeAdminHeld(false);
    LogMessage("Renown queue moved this empty server to playlist %s", g_RenownPlaylistIds[playlist]);
    BeginRenownPlaylistRotation(Rotation_Admin, true);
    return true;
}

// sm_renown_mode, and sm_renown_playlist under its old name: the one admin
// command for what a server runs. Every mode reloads into its own maps and
// rules and holds until the server restarts. "default" hands the choice back
// to the server config, "off" drops to a plain map with no rotation and no
// queue (for test servers).
#define RENOWN_MODE_USAGE "missions, expeditions, blitz, elite, raid, escort, invasion, gauntlet, civilian, fort or aot. Also: default (back to the server config), off (no rotation, no queue)"

// The name an admin typed, as the playlist id: the singular forms work too.
void NormalizeRenownModeArg(char[] id, int maxlen)
{
    TrimString(id);
    LowercaseRenownString(id);
    if (StrEqual(id, "mission")) strcopy(id, maxlen, "missions");
    else if (StrEqual(id, "expedition")) strcopy(id, maxlen, "expeditions");
    else if (StrEqual(id, "none")) strcopy(id, maxlen, "off");
}

public Action CommandRenownPlaylistSwitch(int client, int args)
{
    if (args < 1)
    {
        char current[64];
        GetConVarString(g_CvarPlaylist, current, sizeof(current));
        RenownConsole(client, "Usage: sm_renown_mode <mode>. Modes: %s", RENOWN_MODE_USAGE);
        RenownConsole(client, "Current: %s%s", current[0] != '\0' ? current : "off", g_PlaylistAdminOverrideSet ? " (set by an admin)" : "");
        if (GetCmdReplySource() == SM_REPLY_TO_CHAT)
        {
            RenownReply(client, "Sent to your console");
        }
        return Plugin_Handled;
    }
    char id[32];
    GetCmdArg(1, id, sizeof(id));
    NormalizeRenownModeArg(id, sizeof(id));
    if (StrEqual(id, "default"))
    {
        // Hand control back to server.cfg / renown.cfg from the next map on.
        DropRenownPlaylistOverride();
        LogAction(client, -1, "\"%L\" handed the Renown mode back to the server config", client);
        RenownReply(client, "Server config picks the mode from next map");
        return Plugin_Handled;
    }
    if (StrEqual(id, RENOWN_AOT_TYPE))
    {
        CommandRenownPlaylistAot(client);
        return Plugin_Handled;
    }
    bool off = StrEqual(id, "off");
    int playlist = off ? -1 : FindRenownPlaylist(id);
    if (!off && playlist == -1)
    {
        RenownReply(client, "{error}Unknown mode:{reset} %s", id);
        RenownConsole(client, "Modes: %s", RENOWN_MODE_USAGE);
        return Plugin_Handled;
    }
    SetRenownPlaylistOverride(off ? "" : g_RenownPlaylistIds[playlist]);
    // Held for the admin: the pool no longer moves it back (#151).
    SetRenownModeAdminHeld(true);
    LogAction(client, -1, "\"%L\" set the Renown mode to %s", client, off ? "off" : g_RenownPlaylistIds[playlist]);
    if (off)
    {
        RenownReply(client, "Mode off, reloading %s", g_CurrentMap);
        BeginRenownPlaylistRotation(Rotation_AdminOff, false);
    }
    else
    {
        RenownReply(client, "Mode set to {value}%s{reset}, reloading", g_RenownPlaylistLabels[playlist]);
        BeginRenownPlaylistRotation(Rotation_Admin, true);
    }
    return Plugin_Handled;
}
