#if defined _RENOWN_JOIN_MOTD_INCLUDED
    #endinput
#endif
#define _RENOWN_JOIN_MOTD_INCLUDED

// The join window: when a merc joins, TF2 shows the server's MOTD (its
// motd.txt, "msg" "motd" in the "info" panel). Renown shows renown.tf there
// instead, signed in as the merc's own Steam account with a one-time ticket
// (motd.inc), the same window !renown opens. Without the ticket (no REST in
// Pawn, no sync token, the API down) it opens the public renown.tf.
//
// The stock panel is held back and the portal opens on the next frame: a
// user message hook cannot send a message of its own.

ConVar g_CvarJoinMotd;
// Who has the join window open, by user id, so its close opens the next menu.
int g_RenownJoinMotdUserId[MAXPLAYERS + 1];

void InitRenownJoinMotd()
{
    g_CvarJoinMotd = CreateConVar("renown_join_motd", "1", "Open renown.tf, signed in as the player, in place of the join MOTD", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    if (GetUserMessageType() != UM_BitBuf)
    {
        return;
    }
    UserMsg vguiMenu = GetUserMessageId("VGUIMenu");
    if (vguiMenu != INVALID_MESSAGE_ID)
    {
        HookUserMessage(vguiMenu, OnRenownJoinMotdMessage, true);
    }
}

// TF2's join MOTD: the shown "info" panel that reads the "motd" string table
// entry. Renown's own windows put an address in "msg", and the hidden ad
// panel is not shown, so neither is taken for it.
bool IsRenownJoinMotdPanel(const char[] name, bool show, const char[] msg)
{
    return show && StrEqual(name, "info") && StrEqual(msg, "motd");
}

public Action OnRenownJoinMotdMessage(UserMsg msgId, BfRead message, const int[] players, int playersNum, bool reliable, bool init)
{
    if (!g_CvarJoinMotd.BoolValue || playersNum != 1)
    {
        return Plugin_Continue;
    }
    char name[16];
    message.ReadString(name, sizeof(name));
    bool show = message.ReadByte() != 0;
    int count = message.ReadByte();
    char key[32], value[64], msg[64];
    for (int index = 0; index < count; index++)
    {
        message.ReadString(key, sizeof(key));
        message.ReadString(value, sizeof(value));
        if (StrEqual(key, "msg"))
        {
            strcopy(msg, sizeof(msg), value);
        }
    }
    int client = players[0];
    if (!IsRenownJoinMotdPanel(name, show, msg) || client < 1 || client > MaxClients || IsFakeClient(client))
    {
        return Plugin_Continue;
    }
    RequestFrame(Frame_RenownJoinMotd, GetClientUserId(client));
    return Plugin_Handled;
}

public void Frame_RenownJoinMotd(any userId)
{
    int client = GetClientOfUserId(userId);
    if (client == 0 || !IsClientInGame(client))
    {
        return;
    }
    g_RenownJoinMotdUserId[client] = userId;
    // Signed in, though a merc who just joined is on no team yet: that used
    // to send every joining merc to the public portal, signed out.
    if (IsRenownMercInServer(client))
    {
        OpenRenownPortal(client, false);
        return;
    }
    ShowRenownPublicPortal(client);
}

// The menu TF2 would show next after its own join MOTD: the team menu for a
// merc on no team yet, the class menu for one on a team with no class. A
// spectator, or a merc already playing, gets nothing.
bool GetRenownJoinMotdNextPanel(int team, TFClassType class, char[] panel, int maxlen)
{
    panel[0] = '\0';
    if (team == view_as<int>(TFTeam_Unassigned))
    {
        strcopy(panel, maxlen, "team");
    }
    else if (team == view_as<int>(TFTeam_Red) && class == TFClass_Unknown)
    {
        strcopy(panel, maxlen, "class_red");
    }
    else if (team == view_as<int>(TFTeam_Blue) && class == TFClass_Unknown)
    {
        strcopy(panel, maxlen, "class_blue");
    }
    return panel[0] != '\0';
}

// From the "closed_htmlpage" listener (end_screen.inc). The big window skips
// TF2's map info and team menu on close, so a merc could be left with no menu.
void OnRenownJoinMotdClosed(int client)
{
    if (client < 1 || client > MaxClients || g_RenownJoinMotdUserId[client] == 0)
    {
        return;
    }
    bool same = IsClientInGame(client) && g_RenownJoinMotdUserId[client] == GetClientUserId(client);
    g_RenownJoinMotdUserId[client] = 0;
    char panel[16];
    if (same && !IsFakeClient(client) && GetRenownJoinMotdNextPanel(GetClientTeam(client), TF2_GetPlayerClass(client), panel, sizeof(panel)))
    {
        ShowVGUIPanel(client, panel);
    }
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_JoinMotd()
{
    AssertTrue("the join MOTD is taken", IsRenownJoinMotdPanel("info", true, "motd"));
    AssertFalse("a Renown window with an address is not", IsRenownJoinMotdPanel("info", true, "https://renown.tf"));
    AssertFalse("the hidden ad panel is not", IsRenownJoinMotdPanel("info", false, "motd"));
    AssertFalse("another panel is not", IsRenownJoinMotdPanel("class_red", true, "motd"));
    AssertTrue("the join swap is on by default", g_CvarJoinMotd != null && g_CvarJoinMotd.BoolValue);
    char panel[16];
    AssertTrue("no team yet opens the team menu", GetRenownJoinMotdNextPanel(view_as<int>(TFTeam_Unassigned), TFClass_Unknown, panel, sizeof(panel)) && StrEqual(panel, "team"));
    AssertTrue("RED with no class opens RED's class menu", GetRenownJoinMotdNextPanel(view_as<int>(TFTeam_Red), TFClass_Unknown, panel, sizeof(panel)) && StrEqual(panel, "class_red"));
    AssertTrue("BLU with no class opens BLU's class menu", GetRenownJoinMotdNextPanel(view_as<int>(TFTeam_Blue), TFClass_Unknown, panel, sizeof(panel)) && StrEqual(panel, "class_blue"));
    AssertFalse("a merc already playing gets no menu", GetRenownJoinMotdNextPanel(view_as<int>(TFTeam_Red), TFClass_Soldier, panel, sizeof(panel)));
    AssertFalse("a spectator gets no menu", GetRenownJoinMotdNextPanel(view_as<int>(TFTeam_Spectator), TFClass_Unknown, panel, sizeof(panel)));
}
#endif
