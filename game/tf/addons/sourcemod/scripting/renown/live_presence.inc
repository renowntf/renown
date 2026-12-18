#if defined _RENOWN_LIVE_PRESENCE_INCLUDED
    #endinput
#endif
#define _RENOWN_LIVE_PRESENCE_INCLUDED

// Who the live report names, and when it goes out early. Included from
// live.inc.
//
// A merc who just joined sits on the team screen (Unassigned) or in
// spectator before they play. The live report still names them, so the
// website shows them in their match at once, with no class, not alive and
// the team they are on ("none" or "spectator"). They get no stats, contract
// progress, XP or radar marker: those stay with IsRenownLiveMerc.
//
// A join, a team change, a class pick and a leave send the report about a
// second later instead of on the next 5 second tick, and a heartbeat when the
// server's player count changed, so the website's player count follows too.

// Joins and team changes that come together go out as one report.
#define RENOWN_LIVE_SOON_DELAY 1.0
// A report with no answer after this long no longer holds the next one back.
#define RENOWN_LIVE_OPEN_SECONDS 15

bool g_LivePresenceHooked;
bool g_LiveSoonQueued;
// When the report waiting for its answer went out, 0 when none does.
int g_LiveSentAt;

// The teams a human on the server can be on and still be in the match: the
// mercs' own, the team screen (Unassigned) and spectator. Never the robots'.
bool IsRenownLivePresenceTeam(int team, int mercTeam)
{
    return team == mercTeam || team == view_as<int>(TFTeam_Unassigned) || team == view_as<int>(TFTeam_Spectator);
}

// What the live report says for a player on that team: "none" on the team
// screen, "spectator" in spectator. False on the mercs' team, which the
// report leaves unsaid so an older API reads it as before.
bool GetRenownLiveTeamName(int team, int mercTeam, char[] name, int maxlen)
{
    if (team == mercTeam)
    {
        return false;
    }
    if (team == view_as<int>(TFTeam_Spectator))
    {
        strcopy(name, maxlen, "spectator");
        return true;
    }
    if (team == view_as<int>(TFTeam_Unassigned))
    {
        strcopy(name, maxlen, "none");
        return true;
    }
    return false;
}

// A real person in the match: in the game, not SourceTV, a replay or a bot,
// and on the mercs' team, the team screen or in spectator.
bool IsRenownLivePresent(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsClientSourceTV(client) && !IsClientReplay(client) && !IsFakeClient(client) && IsRenownLivePresenceTeam(GetClientTeam(client), RenownMercTeam());
}

// True while a report sent at `sentAt` still waits for its answer.
bool IsRenownLiveReportOpen(int sentAt, int now)
{
    return sentAt > 0 && now >= sentAt && now - sentAt < RENOWN_LIVE_OPEN_SECONDS;
}

// From CreateRenownTimers, at plugin start and every map start.
void StartRenownLivePresence()
{
    // A map change drops the pending timer with the map.
    g_LiveSoonQueued = false;
    if (g_LivePresenceHooked)
    {
        return;
    }
    g_LivePresenceHooked = true;
    HookEvent("player_team", Event_RenownLivePresence, EventHookMode_Post);
    HookEvent("player_changeclass", Event_RenownLivePresence, EventHookMode_Post);
    HookEvent("player_disconnect", Event_RenownLivePresence, EventHookMode_Post);
}

public void Event_RenownLivePresence(Event event, const char[] name, bool dontBroadcast)
{
    RequestRenownLiveSoon();
}

// The live report about a second from now. The team in player_team is the
// new one, but the player is moved after the event, so the report waits.
void RequestRenownLiveSoon()
{
    if (g_LiveSoonQueued)
    {
        return;
    }
    g_LiveSoonQueued = true;
    CreateTimer(RENOWN_LIVE_SOON_DELAY, Timer_RenownLiveSoon, _, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownLiveSoon(Handle timer)
{
    g_LiveSoonQueued = false;
    // The website's player count comes from the heartbeat (heartbeat.inc).
    if (CountRenownHeartbeatPlayers() != g_HeartbeatPlayers)
    {
        RequestRenownQueueHeartbeat();
    }
    if (IsRenownLiveReportOpen(g_LiveSentAt, GetTime()))
    {
        // One report at a time: this one goes once the last is answered.
        RequestRenownLiveSoon();
        return Plugin_Stop;
    }
    SyncRenownLiveMatch();
    return Plugin_Stop;
}

#if defined _ripext_included_
// A player still joining: who they are and the team they are on, with no
// class, not alive and nothing counted.
JSONObject BuildRenownLiveJoiner(int client)
{
    JSONObject player = new JSONObject();
    player.SetInt("uid", GetClientUserId(client));
    player.SetBool("bot", false);
    char name[MAX_NAME_LENGTH];
    if (GetClientName(client, name, sizeof(name)))
    {
        player.SetString("name", name);
    }
    char steamId[32];
    if (GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        player.SetString("steamId", steamId);
    }
    char team[16];
    if (GetRenownLiveTeamName(GetClientTeam(client), RenownMercTeam(), team, sizeof(team)))
    {
        player.SetString("team", team);
    }
    player.SetBool("alive", false);
    player.SetInt("damage", 0);
    player.SetInt("tankDamage", 0);
    player.SetInt("healing", 0);
    player.SetInt("support", 0);
    player.SetInt("credits", 0);
    return player;
}
#endif

#if defined RENOWN_TESTS
void RunRenownLivePresenceTests()
{
    RunRenownTestSuite("live presence", RenownTest_LivePresence);
}

public void RenownTest_LivePresence()
{
    int unassigned = view_as<int>(TFTeam_Unassigned);
    int spectator = view_as<int>(TFTeam_Spectator);
    int red = view_as<int>(TFTeam_Red);
    int blu = view_as<int>(TFTeam_Blue);

    // Missions and AOT Defend: the mercs are RED.
    AssertTrue("a RED merc is in the match", IsRenownLivePresenceTeam(red, red));
    AssertTrue("the team screen is in the match", IsRenownLivePresenceTeam(unassigned, red));
    AssertTrue("a spectator is in the match", IsRenownLivePresenceTeam(spectator, red));
    AssertFalse("the robots' team is not", IsRenownLivePresenceTeam(blu, red));
    // An Attack mission (aot_side.inc): the mercs are BLU.
    AssertTrue("a BLU merc is on an Attack mission", IsRenownLivePresenceTeam(blu, blu));
    AssertFalse("RED robots are not on an Attack mission", IsRenownLivePresenceTeam(red, blu));
    AssertTrue("the team screen is on an Attack mission", IsRenownLivePresenceTeam(unassigned, blu));

    // What the report says of each.
    char name[16];
    AssertFalse("a merc's team is left unsaid", GetRenownLiveTeamName(red, red, name, sizeof(name)));
    AssertTrue("the team screen is named", GetRenownLiveTeamName(unassigned, red, name, sizeof(name)));
    AssertStrEq("the team screen is none", name, "none");
    AssertTrue("spectator is named", GetRenownLiveTeamName(spectator, red, name, sizeof(name)));
    AssertStrEq("spectator is spectator", name, "spectator");
    AssertFalse("the robots' team is never named", GetRenownLiveTeamName(blu, red, name, sizeof(name)));

    // Only a real merc counts for stats, contracts and the radar.
    AssertFalse("no client is a merc", IsRenownLiveMerc(0));
    AssertFalse("no client is present", IsRenownLivePresent(0));
    AssertFalse("past the last slot is not present", IsRenownLivePresent(MaxClients + 1));

    // One report at a time, and a lost answer holds nothing back for long.
    AssertFalse("nothing sent is not open", IsRenownLiveReportOpen(0, 1000));
    AssertTrue("a report just sent is open", IsRenownLiveReportOpen(1000, 1000));
    AssertTrue("a report waits a while", IsRenownLiveReportOpen(1000, 1000 + RENOWN_LIVE_OPEN_SECONDS - 1));
    AssertFalse("an unanswered report runs out", IsRenownLiveReportOpen(1000, 1000 + RENOWN_LIVE_OPEN_SECONDS));
    AssertFalse("a clock that went back frees it", IsRenownLiveReportOpen(1000, 990));
}
#endif
