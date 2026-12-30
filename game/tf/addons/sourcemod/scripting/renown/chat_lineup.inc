#if defined _RENOWN_CHAT_LINEUP_INCLUDED
    #endinput
#endif
#define _RENOWN_CHAT_LINEUP_INCLUDED

// Defender TFBots' lineup notices (#286). Included from chat_filter.inc.
//
// It rebuilds the bot lineup for every merc who joins, leaves or changes
// team and after each wave, and says so each time:
//   - "Bot lineup changed" is an internal note: one log line for all the
//     changes within RENOWN_CHAT_FILTER_REPEAT seconds, whatever other notes
//     come between them;
//   - "Use command !viewbotlineup ..." is a line a merc can act on: it goes to
//     their chat once per map, also when they reconnect. Not while squad
//     fill is on: the fill's bots are not that line-up (#892).

#define RENOWN_CHAT_LINEUP_HINT "{cmd}!viewbotlineup{reset} shows the next bot team"

// When a lineup change was last logged; 0.0 for never.
float g_RenownChatLineupNoteAt;
// Who saw the hint on this map, by Steam ID.
StringMap g_RenownChatLineupHinted;

bool IsRenownChatLineupNote(const char[] note)
{
    return StrContains(note, "Bot lineup changed") != -1 || StrContains(note, "changed the bot team lineup") != -1;
}

// True when a lineup change was already logged in the last few seconds.
bool IsRenownChatLineupRepeat(float now)
{
    if (g_RenownChatLineupNoteAt > 0.0 && now - g_RenownChatLineupNoteAt < RENOWN_CHAT_FILTER_REPEAT)
    {
        return true;
    }
    g_RenownChatLineupNoteAt = now;
    return false;
}

// A new map: everyone may see the hint once more.
void ResetRenownChatLineupHints()
{
    delete g_RenownChatLineupHinted;
}

// True the first time a merc is named on this map.
bool TakeRenownChatLineupHint(const char[] merc)
{
    if (g_RenownChatLineupHinted == null)
    {
        g_RenownChatLineupHinted = new StringMap();
    }
    return g_RenownChatLineupHinted.SetValue(merc, 1, false);
}

// True when this merc has not seen the hint on this map and squad fill
// (squad_fill.inc) is off. Logged, so the server log shows one line per merc
// and map.
bool ShouldShowRenownChatLineupHint(int client, bool fillOn)
{
    if (fillOn)
    {
        return false;
    }
    char merc[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, merc, sizeof(merc), true))
    {
        FormatEx(merc, sizeof(merc), "#%d", GetClientUserId(client));
    }
    if (!TakeRenownChatLineupHint(merc))
    {
        return false;
    }
    LogMessage("Bot lineup hint shown to %L, once this map", client);
    return true;
}
