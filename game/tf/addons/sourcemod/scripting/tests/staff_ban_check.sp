// Test server only: what tools/staff-ban-check.ts needs to see and do next to
// staff_sync.smx. It prints who asked to join, who got in and who left, bans
// the one player the way StAC does, and adds a bot. Never on a live server.

#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

public Plugin myinfo =
{
    name = "Renown staff ban check",
    author = "Renown",
    description = "Test server only: bans and joins for tools/staff-ban-check.ts",
    version = "1.0.0",
    url = "https://renown.tf"
};

public void OnPluginStart()
{
    RegServerCmd("sm_check_stac", Command_Stac);
    RegServerCmd("sm_check_bot", Command_Bot);
}

public bool OnClientConnect(int client, char[] rejectmsg, int maxlen)
{
    PrintToServer("[BAN CHECK] asked %s", IsFakeClient(client) ? "bot" : "player");
    return true;
}

public void OnClientConnected(int client)
{
    PrintToServer("[BAN CHECK] joined %s", IsFakeClient(client) ? "bot" : "player");
}

public void OnClientDisconnect(int client)
{
    PrintToServer("[BAN CHECK] left %s", IsFakeClient(client) ? "bot" : "player");
}

// As StAC 6.4.0's BanUser does with a player Steam has named.
public Action Command_Stac(int args)
{
    char reason[128];
    GetCmdArgString(reason, sizeof(reason));
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientConnected(client) || IsFakeClient(client))
        {
            continue;
        }
        if (IsClientInGame(client))
        {
            BanClient(client, 0, BANFLAG_AUTO, reason, reason, "stac");
            return Plugin_Handled;
        }
        // BanClient wants a player in the game, and the test's player loads
        // nothing. SourceMod would hand staff_sync these same values: an IP
        // ban, since Steam never named this player.
        Handle plugin = FindPluginByFile("staff_sync.smx");
        Function ban = plugin == null ? INVALID_FUNCTION : GetFunctionByName(plugin, "OnBanClient");
        if (ban == INVALID_FUNCTION)
        {
            PrintToServer("[BAN CHECK] staff_sync is not running");
            return Plugin_Handled;
        }
        Call_StartFunction(plugin, ban);
        Call_PushCell(client);
        Call_PushCell(0);
        Call_PushCell(BANFLAG_IP);
        Call_PushString(reason);
        Call_PushString(reason);
        Call_PushString("stac");
        Call_PushCell(0);
        Call_Finish();
        return Plugin_Handled;
    }
    PrintToServer("[BAN CHECK] no player to ban");
    return Plugin_Handled;
}

public Action Command_Bot(int args)
{
    CreateFakeClient("Example bot");
    return Plugin_Handled;
}
