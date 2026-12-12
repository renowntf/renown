#if defined _RENOWN_BOT_CHAT_INCLUDED
    #endinput
#endif
#define _RENOWN_BOT_CHAT_INCLUDED

// Defender Bots (third_party/defenderbots, shipped prebuilt from its upstream
// release) talks in chat as "[BotManager]": "Adding 6 bot(s)...", "Bot lineup
// changed", "Added 6 bot(s).". Renown adds those bots itself, so the lines are
// noise in a voice that is not Renown's. They are dropped here. The few that
// tell one merc why their ready-up did not count are said again to that merc
// in Renown's voice. The plugin has no setting to turn its chat off.
//
// SourceMod sends PrintToChat as a SayText message (TF2's ChatSayText), so the
// hook reads SayText. A merc's own chat is SayText2 and is never touched.

#define RENOWN_BOT_CHAT_PREFIX "[BotManager]"
#define RENOWN_BOT_CHAT_CHOOSING " is choosing the current bot team lineup."
#define RENOWN_BOT_CHAT_REPHRASE_COUNT 7

enum RenownBotChat
{
    RenownBotChat_Pass = 0,
    RenownBotChat_Drop,
    RenownBotChat_Rephrase
}

// Upstream's instruction to one merc, and how Renown says it.
char g_RenownBotChatRephrase[RENOWN_BOT_CHAT_REPHRASE_COUNT][2][96] =
{
    { "More players are required.", "{error}Not enough mercs on RED to ready up yet.{reset}" },
    { "You're going too fast!", "Wait a moment before you ready up again." },
    { "Someone is currently choosing the next team lineup.", "Someone is picking the bot lineup. Ready up when they are done." },
    { "Choose your bot team lineup first! Use command !choosebotteam or !cbt", "Pick the bot lineup first: type {value}!cbt{reset}." },
    { "Press ready again to start the bots.", "Press ready again to start with bots." },
    { "You can repick your bot team lineup.", "The bot lineup can be picked again." },
    { "Use command !redobots to repick your bot team lineup.", "Type {value}!redobots{reset} to pick the bot lineup again." },
};

UserMsg g_RenownSayText = INVALID_MESSAGE_ID;

void InitRenownBotChat()
{
    g_RenownSayText = GetUserMessageId("SayText");
    if (g_RenownSayText != INVALID_MESSAGE_ID && GetUserMessageType() == UM_BitBuf)
    {
        HookUserMessage(g_RenownSayText, OnRenownBotChatSayText, true);
    }
}

// ---------------------------------------------------------------- pure rules

// The chat text without the colour byte before it and SourceMod's line end
// ("\x01\n") after it.
void TrimRenownBotChatText(const char[] raw, char[] text, int maxlen)
{
    int start = 0;
    while (raw[start] == '\x01' || raw[start] == ' ')
    {
        start++;
    }
    strcopy(text, maxlen, raw[start]);
    int length = strlen(text);
    while (length > 0 && (text[length - 1] == '\n' || text[length - 1] == '\r' || text[length - 1] == '\x01' || text[length - 1] == ' '))
    {
        length--;
        text[length] = '\0';
    }
}

// What Renown does with one line of server chat. For a rephrased line, said
// holds Renown's words (a RenownChat format with colour tokens).
RenownBotChat ClassifyRenownBotChat(const char[] raw, char[] said, int maxlen)
{
    said[0] = '\0';
    char text[256];
    TrimRenownBotChatText(raw, text, sizeof(text));
    int length = strlen(text);
    int choosingLength = strlen(RENOWN_BOT_CHAT_CHOOSING);
    // The one line upstream prints without its tag.
    if (length > choosingLength && StrEqual(text[length - choosingLength], RENOWN_BOT_CHAT_CHOOSING))
    {
        return RenownBotChat_Drop;
    }
    int prefixLength = strlen(RENOWN_BOT_CHAT_PREFIX);
    if (strncmp(text, RENOWN_BOT_CHAT_PREFIX, prefixLength) != 0)
    {
        return RenownBotChat_Pass;
    }
    int start = prefixLength;
    while (text[start] == ' ')
    {
        start++;
    }
    for (int index = 0; index < RENOWN_BOT_CHAT_REPHRASE_COUNT; index++)
    {
        if (StrEqual(text[start], g_RenownBotChatRephrase[index][0]))
        {
            strcopy(said, maxlen, g_RenownBotChatRephrase[index][1]);
            return RenownBotChat_Rephrase;
        }
    }
    return RenownBotChat_Drop;
}

// ---------------------------------------------------------------- hook

public Action OnRenownBotChatSayText(UserMsg msgId, BfRead msg, const int[] players, int playersNum, bool reliable, bool init)
{
    msg.ReadByte();
    char raw[256], said[RENOWN_CHAT_LENGTH];
    msg.ReadString(raw, sizeof(raw));
    RenownBotChat verdict = ClassifyRenownBotChat(raw, said, sizeof(said));
    if (verdict == RenownBotChat_Pass)
    {
        return Plugin_Continue;
    }
    if (verdict == RenownBotChat_Rephrase)
    {
        // A user message cannot be sent from inside this hook: next frame.
        for (int index = 0; index < playersNum; index++)
        {
            int client = players[index];
            if (client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client))
            {
                DataPack pack = new DataPack();
                pack.WriteCell(GetClientUserId(client));
                pack.WriteString(said);
                RequestFrame(Frame_RenownBotChatSay, pack);
            }
        }
    }
    return Plugin_Handled;
}

public void Frame_RenownBotChatSay(DataPack pack)
{
    pack.Reset();
    int client = GetClientOfUserId(pack.ReadCell());
    char said[RENOWN_CHAT_LENGTH];
    pack.ReadString(said, sizeof(said));
    delete pack;
    if (client != 0)
    {
        RenownChat(client, said);
    }
}

// ---------------------------------------------------------------- tests

#if defined RENOWN_TESTS
#include <testing>

void ExpectRenownBotChat(const char[] raw, RenownBotChat expected, const char[] name)
{
    char said[RENOWN_CHAT_LENGTH];
    AssertTrue(name, ClassifyRenownBotChat(raw, said, sizeof(said)) == expected);
}

public void RenownTest_BotChat()
{
    ExpectRenownBotChat("[BotManager] Bot lineup changed\x01\n", RenownBotChat_Drop, "the lineup line is dropped");
    ExpectRenownBotChat("[BotManager] Jun changed the bot team lineup\x01\n", RenownBotChat_Drop, "a merc's lineup change is dropped");
    ExpectRenownBotChat("[BotManager] Adding 6 bot(s)...\x01\n", RenownBotChat_Drop, "adding bots is dropped");
    ExpectRenownBotChat("[BotManager] Added 6 bot(s).\x01\n", RenownBotChat_Drop, "added bots is dropped");
    ExpectRenownBotChat("[BotManager] Bots have been enabled.", RenownBotChat_Drop, "bots enabled is dropped");
    ExpectRenownBotChat("[BotManager] You will play a game with bots.", RenownBotChat_Drop, "the bot game line is dropped");
    ExpectRenownBotChat("Jun is choosing the current bot team lineup.\x01\n", RenownBotChat_Drop, "the untagged choosing line is dropped");
    ExpectRenownBotChat("\x01[BotManager] Bot team lineup can now be changed.", RenownBotChat_Drop, "a colour byte first still matches");

    char said[RENOWN_CHAT_LENGTH];
    AssertTrue("the lineup hint is said again", ClassifyRenownBotChat("[BotManager] Choose your bot team lineup first! Use command !choosebotteam or !cbt\x01\n", said, sizeof(said)) == RenownBotChat_Rephrase);
    AssertStrEq("the lineup hint in Renown's words", said, "Pick the bot lineup first: type {value}!cbt{reset}.");
    AssertTrue("not enough mercs is said again", ClassifyRenownBotChat("[BotManager] More players are required.\x01\n", said, sizeof(said)) == RenownBotChat_Rephrase);

    ExpectRenownBotChat("\x01\x07D4A017[Renown]\x01 Wave 3 cleared\x01\n", RenownBotChat_Pass, "Renown's own line passes");
    ExpectRenownBotChat("Heavy Bot : you took my name\x01\n", RenownBotChat_Pass, "a bot's banter passes");
    ExpectRenownBotChat("Jun: [BotManager] lol", RenownBotChat_Pass, "a merc quoting the tag passes");
    ExpectRenownBotChat("", RenownBotChat_Pass, "an empty line passes");
}
#endif
