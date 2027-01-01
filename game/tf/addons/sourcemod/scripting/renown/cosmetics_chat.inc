#if defined _RENOWN_COSMETICS_CHAT_INCLUDED
    #endinput
#endif
#define _RENOWN_COSMETICS_CHAT_INCLUDED

// Cosmetics: a merc's look, and their title and name paint in chat.
// Included from cosmetics.inc.

// ---------------------------------------------------------------- looks

bool HasRenownCosmeticLook(int client)
{
    return client >= 1 && client <= MaxClients && (HasRenownHonorTitle(client) || g_RenownCosmeticPaintId[client][0] != '\0' || g_RenownCosmeticTitleId[client][0] != '\0');
}

// The equipped title and its quality colour ("RRGGBB"), from the catalog; a
// custom title is the merc's own words, in Unique yellow until the catalog has
// come. False when the merc wears none, or its name is not known yet.
bool GetRenownCosmeticTitle(int client, char[] title, int titleLength, char[] titleHex, int titleHexLength)
{
    title[0] = '\0';
    titleHex[0] = '\0';
    char entry[RENOWN_COSMETIC_TITLE_LENGTH + 8];
    if (g_RenownCosmeticTitleId[client][0] == '\0')
    {
        return false;
    }
    bool known = g_RenownCosmeticTitles != null && g_RenownCosmeticTitles.GetString(g_RenownCosmeticTitleId[client], entry, sizeof(entry)) && strlen(entry) > 6;
    bool custom = g_RenownCosmeticTitleText[client][0] != '\0';
    if (!known && !custom)
    {
        return false;
    }
    if (known)
    {
        strcopy(titleHex, titleHexLength < 7 ? titleHexLength : 7, entry);
    }
    else
    {
        strcopy(titleHex, titleHexLength, "FFD700");
    }
    if (custom)
    {
        strcopy(title, titleLength, g_RenownCosmeticTitleText[client]);
    }
    else
    {
        strcopy(title, titleLength, entry[6]);
    }
    return true;
}

// The equipped title (with its quality colour) and name colour, from the
// catalog. An honour the merc holds today goes before the equipped title, and
// needs no catalog. False when nothing resolves.
bool GetRenownCosmeticChatLook(int client, char[] title, int titleLength, char[] titleHex, int titleHexLength, char[] nameHex, int nameHexLength)
{
    title[0] = '\0';
    titleHex[0] = '\0';
    nameHex[0] = '\0';
    bool honor = GetRenownHonorTitle(client, title, titleLength);
    if (honor)
    {
        strcopy(titleHex, titleHexLength, RENOWN_HONOR_COLOR);
    }
    if (!HasRenownCosmeticLook(client) || g_RenownCosmeticTitles == null || g_RenownCosmeticPaints == null)
    {
        return honor;
    }
    if (!honor)
    {
        GetRenownCosmeticTitle(client, title, titleLength, titleHex, titleHexLength);
    }
    char paint[8];
    if (g_RenownCosmeticPaintId[client][0] != '\0' && g_RenownCosmeticPaints.GetString(g_RenownCosmeticPaintId[client], paint, sizeof(paint)))
    {
        ResolveRenownCosmeticPaint(paint, GetClientTeam(client), nameHex, nameHexLength);
    }
    return title[0] != '\0' || nameHex[0] != '\0';
}

// The colour of the name's second half, "RRGGBB", or empty: only a two-colour
// paint has one (Smissmas Spirit).
void GetRenownCosmeticNameHex2(int client, char[] nameHex2, int maxlen)
{
    nameHex2[0] = '\0';
    if (g_RenownCosmeticPaints2 != null && g_RenownCosmeticPaintId[client][0] != '\0')
    {
        g_RenownCosmeticPaints2.GetString(g_RenownCosmeticPaintId[client], nameHex2, maxlen);
    }
}

// ---------------------------------------------------------------- chat

public Action OnRenownCosmeticSayText2(UserMsg msgId, BfRead msg, const int[] players, int playersNum, bool reliable, bool init)
{
    if (g_CvarRenownCosmeticsChat == null || !g_CvarRenownCosmeticsChat.BoolValue || playersNum <= 0)
    {
        return Plugin_Continue;
    }
    int author = msg.ReadByte();
    bool chat = msg.ReadByte() != 0;
    if (!chat || author < 1 || author > MaxClients || !IsClientInGame(author) || IsFakeClient(author) || !HasRenownCosmeticLook(author))
    {
        return Plugin_Continue;
    }
    char format[64], name[MAX_NAME_LENGTH], message[RENOWN_COSMETIC_CHAT_LENGTH];
    msg.ReadString(format, sizeof(format));
    msg.ReadString(name, sizeof(name));
    msg.ReadString(message, sizeof(message));

    char title[RENOWN_COSMETIC_TITLE_LENGTH], titleHex[8], nameHex[8];
    if (!GetRenownCosmeticChatLook(author, title, sizeof(title), titleHex, sizeof(titleHex), nameHex, sizeof(nameHex)))
    {
        return Plugin_Continue;
    }
    char nameHex2[8], line[RENOWN_COSMETIC_CHAT_LENGTH];
    GetRenownCosmeticNameHex2(author, nameHex2, sizeof(nameHex2));
    if (!FormatRenownCosmeticChat(format, title, titleHex, nameHex, name, message, line, sizeof(line), nameHex2))
    {
        return Plugin_Continue;
    }
    // A user message cannot be sent from inside a user message hook: send the
    // new line to the same players on the next frame.
    DataPack pack = new DataPack();
    pack.WriteCell(GetClientUserId(author));
    pack.WriteString(line);
    pack.WriteCell(playersNum);
    for (int index = 0; index < playersNum; index++)
    {
        pack.WriteCell(players[index] >= 1 && players[index] <= MaxClients && IsClientInGame(players[index]) ? GetClientUserId(players[index]) : 0);
    }
    RequestFrame(Frame_RenownCosmeticChat, pack);
    return Plugin_Handled;
}

public void Frame_RenownCosmeticChat(any data)
{
    DataPack pack = view_as<DataPack>(data);
    pack.Reset();
    int author = GetClientOfUserId(pack.ReadCell());
    char line[RENOWN_COSMETIC_CHAT_LENGTH];
    pack.ReadString(line, sizeof(line));
    int count = pack.ReadCell();
    int[] targets = new int[count];
    int total = 0;
    for (int index = 0; index < count; index++)
    {
        int target = GetClientOfUserId(pack.ReadCell());
        // SourceTV is a fake client that records the chat: it gets the line too.
        if (target > 0 && IsClientInGame(target) && (!IsFakeClient(target) || IsClientSourceTV(target)))
        {
            targets[total++] = target;
        }
    }
    delete pack;
    SendRenownPlayerChat(targets, total, author, line);
}

// Sends a finished line as player chat, the message TF2 itself uses, past the
// chat hooks. Not from inside a user message hook. A game without SayText2
// gets a plain chat line.
void SendRenownPlayerChat(const int[] targets, int total, int author, const char[] line)
{
    if (total <= 0)
    {
        return;
    }
    if (g_RenownSayText2 == INVALID_MESSAGE_ID || GetUserMessageType() != UM_BitBuf)
    {
        for (int index = 0; index < total; index++)
        {
            PrintToChat(targets[index], "%s", line);
        }
        return;
    }
    Handle message = StartMessageEx(g_RenownSayText2, targets, total, USERMSG_RELIABLE | USERMSG_BLOCKHOOKS);
    if (message == null)
    {
        return;
    }
    BfWrite bitbuf = UserMessageToBfWrite(message);
    // The author decides the \x03 colour; one who just left, or who is on
    // another server, is the world.
    bitbuf.WriteByte(author);
    bitbuf.WriteByte(true);
    bitbuf.WriteString(line);
    EndMessage();
}
