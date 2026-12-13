#if defined _RENOWN_AUTO_UPDATE_INCLUDED
    #endinput
#endif
#define _RENOWN_AUTO_UPDATE_INCLUDED

// Updater (updater.smx) is optional: renown.sp undefines REQUIRE_PLUGIN first.
#include <updater>

// Optional auto-update through Updater (updater.smx). Renown's servers run
// the titan build of it, which only takes https update files from our own
// hosts. Without Updater, or with renown_update_channel "off" (the default),
// nothing here runs and the game autoship alone installs builds.
//
// renown_update_channel picks the builds Updater installs:
//   off     none (the default)
//   test    <root>/test/renown.txt: the build the test servers run first
//   stable  <root>/stable/renown.txt: the build the live servers run, the
//           same one the game autoship installs, so the two never swap
//           renown.smx back and forth
// <root> is RENOWN_UPDATE_ROOT, titan's file host (zeus.titan.tf, the same
// one that serves the game's downloads). Each channel folder holds a copy of
// one immutable build (tools/updater-pack.ts writes builds,
// tools/updater-publish.sh copies one into a channel). Updater installs what
// the channel names whenever it differs from this plugin's version
// (RENOWN_PLUGIN_VERSION, one per build), so a rollback is the previous
// build copied back.
//
// Renown asks for a check when it joins Updater's list and at every map
// start, so a published build or a rollback reaches a server within a map.
// A local build (no commit stamped) never asks: its version says nothing
// about what it holds.
//
// The new files run from the next map: SourceMod loads a plugin again when
// its file changed at a map change. An empty server changes to the same map
// at once; a server with people on keeps its map and run.

#define RENOWN_UPDATE_ROOT "https://zeus.titan.tf/sm/renown"

ConVar g_RenownUpdateChannel;
// The update file Renown is on Updater's list with; empty while it is not.
char g_RenownUpdateUrl[PLATFORM_MAX_PATH];

void InitRenownAutoUpdate()
{
    g_RenownUpdateChannel = CreateConVar("renown_update_channel", "off", "Which Renown builds Updater (updater.smx) installs: off, test or stable", FCVAR_PROTECTED);
    g_RenownUpdateChannel.AddChangeHook(OnRenownUpdateChannelChanged);
}

void OnRenownUpdateChannelChanged(ConVar cvar, const char[] oldValue, const char[] newValue)
{
    RefreshRenownUpdater(true);
}

// Every map start: join or leave Updater's list as the cfg files say, then
// check for a new build.
// Called last in OnConfigsExecuted: a server that changes map for a new build
// does it after the rest is set up.
void RenownAutoUpdateConfigsExecuted()
{
    RefreshRenownUpdater(true);
}

public void OnLibraryAdded(const char[] name)
{
    if (StrEqual(name, "updater"))
    {
        // A new Updater has an empty list.
        g_RenownUpdateUrl[0] = '\0';
        RefreshRenownUpdater(true);
    }
}

public void OnLibraryRemoved(const char[] name)
{
    if (StrEqual(name, "updater"))
    {
        g_RenownUpdateUrl[0] = '\0';
    }
}

// The update file of a channel; false for "off" and anything unknown.
bool RenownUpdateUrl(const char[] channel, char[] url, int size)
{
    url[0] = '\0';
    if (!StrEqual(channel, "test") && !StrEqual(channel, "stable"))
    {
        return false;
    }
    Format(url, size, "%s/%s/renown.txt", RENOWN_UPDATE_ROOT, channel);
    return true;
}

void RefreshRenownUpdater(bool check)
{
    if (g_RenownUpdateChannel == null || !LibraryExists("updater"))
    {
        return;
    }
    char channel[16], url[PLATFORM_MAX_PATH];
    g_RenownUpdateChannel.GetString(channel, sizeof(channel));
    TrimString(channel);
    bool wanted = RenownUpdateUrl(channel, url, sizeof(url));
    if (!wanted && channel[0] != '\0' && !StrEqual(channel, "off"))
    {
        LogError("renown_update_channel \"%s\" is not off, test or stable: Renown does not use Updater", channel);
    }
    if (wanted && strlen(RENOWN_BUILD_COMMIT) != 40)
    {
        LogMessage("Renown %s is a local build: it does not ask Updater for %s builds", RENOWN_PLUGIN_VERSION, channel);
        wanted = false;
        url[0] = '\0';
    }

    if (!wanted)
    {
        if (g_RenownUpdateUrl[0] != '\0')
        {
            Updater_RemovePlugin();
            g_RenownUpdateUrl[0] = '\0';
            LogMessage("Renown %s: off Updater's list (renown_update_channel %s)", RENOWN_PLUGIN_VERSION, channel);
        }
        return;
    }
    if (!StrEqual(url, g_RenownUpdateUrl))
    {
        strcopy(g_RenownUpdateUrl, sizeof(g_RenownUpdateUrl), url);
        Updater_AddPlugin(url);
        LogMessage("Renown %s: Updater installs the %s builds from %s", RENOWN_PLUGIN_VERSION, channel, url);
    }
    if (check)
    {
        // Updater checks a plugin it has once a day by itself; Renown asks
        // now. False while a check or a download is already running.
        Updater_ForceUpdate();
    }
}

public void Updater_OnPluginUpdated()
{
    if (CountRenownPeople() > 0)
    {
        LogMessage("Renown %s: Updater installed a new build; it runs from the next map", RENOWN_PLUGIN_VERSION);
        return;
    }
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    LogMessage("Renown %s: Updater installed a new build; changing to %s to run it on this empty server", RENOWN_PLUGIN_VERSION, map);
    ForceChangeLevel(map, "Renown update");
}

// People connected or connecting; bots do not count.
int CountRenownPeople()
{
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientConnected(client) && !IsFakeClient(client))
        {
            count++;
        }
    }
    return count;
}
