#if defined _RENOWN_UPGRADE_LIST_INCLUDED
    #endinput
#endif
#define _RENOWN_UPGRADE_LIST_INCLUDED

// The list of bought upgrades TF2 sends to a merc (renowntf/renown#376).
//
// TF2 keeps every upgrade a merc bought in the run and gives it back when they
// return or change class. After each item it restores it sends the merc the
// whole list again: a "clear", then one unreliable message per purchase. All of
// that lands in one tick, in a buffer of 4000 bytes (about 430 messages). Some
// 60 purchases times 7 items already burst it, and a merc who came back to a
// long run lost the connection as they picked a class.
//
// Renown holds those messages back, keeps the last copy of the list only, and
// sends it from the next frame on as reliable messages, a few per frame. The
// clear is held too: TF2 reads reliable messages first, so a clear left on the
// unreliable side would wipe the list just sent.

// How many purchases go out per frame.
#define RENOWN_UPGRADE_LIST_PART 40
// TF2's own burst from here on is near its limit, so the log gets a line.
#define RENOWN_UPGRADE_LIST_BURST 400

enum struct RenownUpgradeEntry
{
    int class;
    int defindex;
    int upgrade;
    int cost;
}

UserMsg g_RenownUpgradeClearMessage = INVALID_MESSAGE_ID;
UserMsg g_RenownUpgradeValueMessage = INVALID_MESSAGE_ID;
ArrayList g_RenownUpgradeList[MAXPLAYERS + 1];
// The next purchase to send, and whether the clear goes out before it.
int g_RenownUpgradeNext[MAXPLAYERS + 1];
bool g_RenownUpgradeClearDue[MAXPLAYERS + 1];
// Whose list is being sent, by user id, so a slot that changes hands starts anew.
int g_RenownUpgradeUserId[MAXPLAYERS + 1];
// The messages TF2 wanted to send since the last frame.
int g_RenownUpgradeHeld[MAXPLAYERS + 1];

void InitRenownUpgradeList()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RenownUpgradeList[client] = new ArrayList(sizeof(RenownUpgradeEntry));
    }
    if (GetUserMessageType() != UM_BitBuf)
    {
        return;
    }
    g_RenownUpgradeClearMessage = GetUserMessageId("MVMLocalPlayerUpgradesClear");
    g_RenownUpgradeValueMessage = GetUserMessageId("MVMLocalPlayerUpgradesValue");
    if (g_RenownUpgradeClearMessage == INVALID_MESSAGE_ID || g_RenownUpgradeValueMessage == INVALID_MESSAGE_ID)
    {
        LogError("Renown cannot pace TF2's upgrade list: its messages are not there");
        return;
    }
    HookUserMessage(g_RenownUpgradeClearMessage, OnRenownUpgradeListClear, true);
    HookUserMessage(g_RenownUpgradeValueMessage, OnRenownUpgradeListValue, true);
}

// The one merc a message is for, or 0 to leave the message to TF2.
int GetRenownUpgradeListClient(const int[] players, int playersNum)
{
    if (playersNum != 1 || players[0] < 1 || players[0] > MaxClients || !IsClientInGame(players[0]))
    {
        return 0;
    }
#if defined RENOWN_TESTS
    if (IsRenownTestMerc(players[0]))
    {
        return players[0];
    }
#endif
    return IsFakeClient(players[0]) ? 0 : players[0];
}

public Action OnRenownUpgradeListClear(UserMsg msgId, BfRead message, const int[] players, int playersNum, bool reliable, bool init)
{
    int client = GetRenownUpgradeListClient(players, playersNum);
    if (client == 0)
    {
        return Plugin_Continue;
    }
    g_RenownUpgradeList[client].Clear();
    g_RenownUpgradeNext[client] = 0;
    g_RenownUpgradeClearDue[client] = true;
    QueueRenownUpgradeList(client);
    return Plugin_Handled;
}

public Action OnRenownUpgradeListValue(UserMsg msgId, BfRead message, const int[] players, int playersNum, bool reliable, bool init)
{
    int client = GetRenownUpgradeListClient(players, playersNum);
    if (client == 0)
    {
        return Plugin_Continue;
    }
    RenownUpgradeEntry entry;
    entry.class = message.ReadByte();
    entry.defindex = message.ReadWord();
    entry.upgrade = message.ReadByte();
    entry.cost = message.ReadWord();
    g_RenownUpgradeList[client].PushArray(entry, sizeof(entry));
    QueueRenownUpgradeList(client);
    return Plugin_Handled;
}

// A user message hook cannot send a message of its own, so the next frame does.
void QueueRenownUpgradeList(int client)
{
    g_RenownUpgradeHeld[client]++;
    int userId = GetClientUserId(client);
    if (g_RenownUpgradeUserId[client] == userId)
    {
        return;
    }
    g_RenownUpgradeUserId[client] = userId;
    RequestFrame(Frame_RenownUpgradeList, userId);
}

public void Frame_RenownUpgradeList(any userId)
{
    int client = GetClientOfUserId(userId);
    if (client == 0 || g_RenownUpgradeUserId[client] != userId)
    {
        return;
    }
    if (IsClientInGame(client) && SendRenownUpgradeListPart(client))
    {
        RequestFrame(Frame_RenownUpgradeList, userId);
        return;
    }
    ResetRenownUpgradeList(client);
}

void ResetRenownUpgradeList(int client)
{
    g_RenownUpgradeList[client].Clear();
    g_RenownUpgradeNext[client] = 0;
    g_RenownUpgradeClearDue[client] = false;
    g_RenownUpgradeUserId[client] = 0;
    g_RenownUpgradeHeld[client] = 0;
}

// Sends the next part of the merc's list. True while more is left.
bool SendRenownUpgradeListPart(int client)
{
    int total = g_RenownUpgradeList[client].Length;
    if (g_RenownUpgradeHeld[client] >= RENOWN_UPGRADE_LIST_BURST)
    {
        LogMessage("Renown upgrade list: TF2 had %d messages for one merc in one tick, sent as %d in parts", g_RenownUpgradeHeld[client], total);
    }
    g_RenownUpgradeHeld[client] = 0;
    if (g_RenownUpgradeClearDue[client])
    {
        g_RenownUpgradeClearDue[client] = false;
        BfWrite clear = StartRenownUpgradeListMessage(g_RenownUpgradeClearMessage, client);
        if (clear != null)
        {
            clear.WriteByte(0);
            EndMessage();
        }
    }
    RenownUpgradeEntry entry;
    for (int sent = 0; sent < RENOWN_UPGRADE_LIST_PART && g_RenownUpgradeNext[client] < total; sent++)
    {
        g_RenownUpgradeList[client].GetArray(g_RenownUpgradeNext[client], entry, sizeof(entry));
        g_RenownUpgradeNext[client]++;
        BfWrite value = StartRenownUpgradeListMessage(g_RenownUpgradeValueMessage, client);
        if (value != null)
        {
            value.WriteByte(entry.class);
            value.WriteWord(entry.defindex);
            value.WriteByte(entry.upgrade);
            value.WriteWord(entry.cost);
            EndMessage();
        }
    }
    return g_RenownUpgradeNext[client] < total;
}

BfWrite StartRenownUpgradeListMessage(UserMsg message, int client)
{
    int players[1];
    players[0] = client;
    return UserMessageToBfWrite(StartMessageEx(message, players, 1, USERMSG_RELIABLE | USERMSG_BLOCKHOOKS));
}

#if defined RENOWN_TESTS
#include <testing>

// Sends the list as TF2 does: a clear, then one message per purchase.
void SendRenownTestUpgradeList(int client, int purchases)
{
    int players[1];
    players[0] = client;
    BfWrite data = UserMessageToBfWrite(StartMessageEx(g_RenownUpgradeClearMessage, players, 1));
    data.WriteByte(0);
    EndMessage();
    for (int index = 0; index < purchases; index++)
    {
        data = UserMessageToBfWrite(StartMessageEx(g_RenownUpgradeValueMessage, players, 1));
        data.WriteByte(3);
        // 65535 is TF2's "no item": an upgrade of the merc, not of a weapon.
        data.WriteWord(index == 0 ? 65535 : index);
        data.WriteByte(index % 60);
        data.WriteWord(400);
        EndMessage();
    }
}

// 90 purchases sent seven times in one tick, as on a return to a long run.
public void RenownTest_UpgradeList()
{
    // Defined in weapons_jobs_tests.inc.
    FreeRenownWeaponJobSlots();
    int client = CreateRenownWeaponJobClient("Renown Test Merc Upgrades", TFTeam_Red, TFClass_Soldier);
    AssertTrue("a stand-in merc", client > 0);
    ResetRenownUpgradeList(client);
    for (int copy = 0; copy < 7; copy++)
    {
        SendRenownTestUpgradeList(client, 90);
    }
    int held = g_RenownUpgradeHeld[client];
    int kept = g_RenownUpgradeList[client].Length;
    bool clearDue = g_RenownUpgradeClearDue[client];
    RenownUpgradeEntry first, last;
    if (kept == 90)
    {
        g_RenownUpgradeList[client].GetArray(0, first, sizeof(first));
        g_RenownUpgradeList[client].GetArray(89, last, sizeof(last));
    }
    bool more = SendRenownUpgradeListPart(client);
    int afterOne = g_RenownUpgradeNext[client];
    bool clearSent = !g_RenownUpgradeClearDue[client];
    // A purchase in between sends the list again: it starts over.
    SendRenownTestUpgradeList(client, 91);
    int restarted = g_RenownUpgradeNext[client];
    int parts = 1;
    while (SendRenownUpgradeListPart(client) && parts < 20)
    {
        parts++;
    }
    int sent = g_RenownUpgradeNext[client];
    int looped = g_RenownUpgradeHeld[client];
    ResetRenownUpgradeList(client);
    KickClient(client, "Renown test");

    AssertEq("all 637 messages are held back", held, 637);
    AssertEq("one copy of the list is kept", kept, 90);
    AssertTrue("the clear goes with it", clearDue && clearSent);
    AssertEq("a class is read", first.class, 3);
    AssertEq("a purchase without an item is read", first.defindex, 65535);
    AssertEq("an item is read", last.defindex, 89);
    AssertEq("an upgrade is read", last.upgrade, 29);
    AssertEq("a price is read", last.cost, 400);
    AssertTrue("one frame does not send it all", more);
    AssertEq("one frame sends one part", afterOne, RENOWN_UPGRADE_LIST_PART);
    AssertEq("a new list starts over", restarted, 0);
    AssertEq("91 purchases take three frames", parts, 3);
    AssertEq("every purchase is sent", sent, 91);
    AssertEq("Renown's own messages are not held back again", looped, 0);
}
#endif
