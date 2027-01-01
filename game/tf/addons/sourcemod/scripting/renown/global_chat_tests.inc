#if defined _RENOWN_GLOBAL_CHAT_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GLOBAL_CHAT_TESTS_INCLUDED

// Global chat: unit tests of its rules (test build only, run from
// tests.inc). Included from global_chat.inc. Example text only.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_GlobalChat()
{
    // A line id is 17 digits and nothing else reaches a request.
    AssertTrue("a line id", IsRenownGlobalChatId("17964641257770000"));
    AssertFalse("an empty id", IsRenownGlobalChatId(""));
    AssertFalse("a short id", IsRenownGlobalChatId("1796464125777000"));
    AssertFalse("a long id", IsRenownGlobalChatId("179646412577700001"));
    AssertFalse("a query in the id", IsRenownGlobalChatId("1796464125777&x=1"));
    AssertFalse("letters in the id", IsRenownGlobalChatId("1796464125777000a"));

    // Text is printed as plain text: no color bytes, no quotes of a command.
    char text[64];
    strcopy(text, sizeof(text), "  \x07FF0000red \x01alert\x08  ");
    AssertTrue("text is left", CleanRenownGlobalChatText(text));
    AssertStrEq("control bytes become spaces", text, "FF0000red  alert");
    strcopy(text, sizeof(text), "\"gg all\"");
    AssertTrue("a quoted argument", CleanRenownGlobalChatText(text));
    AssertStrEq("quotes of a console command are dropped", text, "gg all");
    strcopy(text, sizeof(text), " \x01\x03 \t ");
    AssertFalse("only control bytes and spaces", CleanRenownGlobalChatText(text));
    strcopy(text, sizeof(text), "gg allX");
    text[6] = 0xC3;
    AssertTrue("a line cut in the middle of a character", CleanRenownGlobalChatText(text));
    AssertStrEq("the half character becomes a question mark", text, "gg all?");
    strcopy(text, sizeof(text), "");
    AssertFalse("nothing typed", CleanRenownGlobalChatText(text));
    strcopy(text, sizeof(text), "100% {gold}free %s");
    AssertTrue("percent and braces", CleanRenownGlobalChatText(text));
    AssertStrEq("percent signs and braces stay text", text, "100% {gold}free %s");

    // A long line is cut into pieces at a space, never inside a character.
    AssertEq("a short text is one piece", RenownGlobalChatPieceEnd("hello there", 0, 40), 11);
    AssertEq("cut at the last space of the second half", RenownGlobalChatPieceEnd("aaaa bbbb cccc dddd", 0, 12), 9);
    AssertEq("the next piece starts where the last ended", RenownGlobalChatPieceEnd("aaaa bbbb cccc dddd", 10, 12), 19);
    AssertEq("no space: cut at the limit", RenownGlobalChatPieceEnd("abcdefghijklmnopqrstuvwxyz", 0, 10), 10);
    // "é" is two bytes (C3 A9): a cut never lands between them.
    AssertEq("a two-byte character stays whole", RenownGlobalChatPieceEnd("abc\xC3\xA9\xC3\xA9\xC3\xA9\xC3\xA9", 0, 6), 5);
    // "€" is three bytes (E2 82 AC).
    AssertEq("a three-byte character stays whole", RenownGlobalChatPieceEnd("ab\xE2\x82\xAC\xE2\x82\xAC\xE2\x82\xAC", 0, 6), 5);
    AssertEq("a start past the end", RenownGlobalChatPieceEnd("abc", 9, 10), 3);
    AssertEq("a limit below one character still moves on", RenownGlobalChatPieceEnd("abcdefgh", 0, 0), 4);

    // Every piece of a long text ends later than it starts, so the print
    // loop always finishes.
    char longText[RENOWN_GLOBAL_CHAT_TEXT];
    for (int index = 0; index < sizeof(longText) - 1; index++)
    {
        longText[index] = index % 7 == 6 ? ' ' : 'a';
    }
    longText[sizeof(longText) - 1] = '\0';
    int start = 0, pieces = 0, length = strlen(longText);
    bool moved = true;
    while (start < length && moved)
    {
        int end = RenownGlobalChatPieceEnd(longText, start, 180);
        moved = end > start && end - start <= 180;
        start = end;
        while (start < length && longText[start] == ' ')
        {
            start++;
        }
        pieces++;
    }
    AssertTrue("every piece moves on and fits", moved);
    AssertEq("the longest line is printed in six pieces", pieces, 6);

    // The longest announcement (600 characters) reaches chat whole
    // (notifications.inc): 515 letters and 85 spaces.
    char notice[601], noticePiece[RENOWN_NOTICE_CHAT_BYTES + 1];
    for (int index = 0; index < sizeof(notice) - 1; index++)
    {
        notice[index] = index % 7 == 6 ? ' ' : 'a';
    }
    notice[sizeof(notice) - 1] = '\0';
    int noticeAt = 0, noticeLines = 0, noticeLetters = 0;
    // The first line shares its room with a long title.
    while (TakeRenownNoticePiece(notice, noticeAt, noticeLines == 0 ? RenownNoticeFirstRoom(95) : RENOWN_NOTICE_CHAT_BYTES, noticePiece, sizeof(noticePiece)))
    {
        noticeLines++;
        for (int index = 0; noticePiece[index] != '\0'; index++)
        {
            noticeLetters += noticePiece[index] == 'a' ? 1 : 0;
        }
    }
    AssertEq("no letter of a long announcement is lost", noticeLetters, 515);
    AssertEq("a long announcement takes four lines", noticeLines, 4);
    AssertEq("a short title leaves room for text", RenownNoticeFirstRoom(20), 208);
    AssertEq("the longest title has its own line", RenownNoticeFirstRoom(RENOWN_NOTICE_TITLE_LENGTH - 1), 0);
    noticeAt = 0;
    AssertFalse("an announcement without text has no piece", TakeRenownNoticePiece("", noticeAt, RENOWN_NOTICE_CHAT_BYTES, noticePiece, sizeof(noticePiece)));

    // A name is cut to whole characters.
    char name[32];
    CopyRenownGlobalChatName("Example Saxton", name, sizeof(name), 64);
    AssertStrEq("a name that fits", name, "Example Saxton");
    CopyRenownGlobalChatName("abc\xC3\xA9\xC3\xA9", name, sizeof(name), 4);
    AssertStrEq("a long name is cut before a split character", name, "abc");
    CopyRenownGlobalChatName("Example Saxton", name, 8, 64);
    AssertStrEq("a small buffer is never overrun", name, "Example");

    // A line from another server is local chat's line with a grey server tag
    // in front, and nothing else (#274).
    char header[RENOWN_GLOBAL_CHAT_HEADER_LENGTH], relayed[RENOWN_GLOBAL_CHAT_MESSAGE_BYTES + 1], local[RENOWN_COSMETIC_CHAT_LENGTH], tagged[RENOWN_GLOBAL_CHAT_MESSAGE_BYTES + 1];
    AssertTrue("the local line", FormatRenownCosmeticChat("TF_Chat_All", "Robot Wrecker", "CF6A32", "B8383B", "Example Merc", "gg all", local, sizeof(local)));
    FormatRenownGlobalChatHeader("Example Missions 01", "Robot Wrecker", "CF6A32", "B8383B", "Example Merc", header, sizeof(header));
    FormatEx(relayed, sizeof(relayed), "\x01%s%s", header, "gg all");
    FormatEx(tagged, sizeof(tagged), "\x01\x07C8CBC2(Example Missions 01)\x01 %s", local[1]);
    AssertStrEq("a relayed line is the local line after the tag", relayed, tagged);
    // A two-colour paint is the same on both too (#674).
    AssertTrue("the local two-colour line", FormatRenownCosmeticChat("TF_Chat_All", "Robot Wrecker", "CF6A32", "B8383B", "Example Merc", "gg all", local, sizeof(local), "4C6B22"));
    FormatRenownGlobalChatHeader("Example Missions 01", "Robot Wrecker", "CF6A32", "B8383B", "Example Merc", header, sizeof(header), "4C6B22");
    FormatEx(relayed, sizeof(relayed), "\x01%s%s", header, "gg all");
    FormatEx(tagged, sizeof(tagged), "\x01\x07C8CBC2(Example Missions 01)\x01 %s", local[1]);
    AssertStrEq("a relayed two-colour line is the local line after the tag", relayed, tagged);
    AssertTrue("the relayed name has its second colour", StrContains(header, "\x07B8383BExampl\x074C6B22e Merc\x01") != -1);
    // No title and no paint: the team colour, as TF2 draws the name itself.
    char hex[8];
    GetRenownChatTeamHex(view_as<int>(TFTeam_Red), hex, sizeof(hex));
    FormatRenownGlobalChatHeader("Example Missions 01", "", "", hex, "Example Merc", header, sizeof(header));
    AssertStrEq("a RED merc with no look", header, "\x07C8CBC2(Example Missions 01)\x01 \x07FF4040Example Merc\x01 :  ");
    GetRenownChatTeamHex(view_as<int>(TFTeam_Blue), hex, sizeof(hex));
    AssertStrEq("BLU's chat colour", hex, "99CCFF");
    FormatRenownGlobalChatHeader("Web", "", "", "", "Example Merc", header, sizeof(header));
    AssertStrEq("a line from the site", header, "\x07C8CBC2(Web)\x01 \x07CCCCCCExample Merc\x01 :  ");
    FormatRenownGlobalChatHeader("", "", "", "", "", header, sizeof(header));
    AssertStrEq("a system line has no header", header, "");
    CopyRenownGlobalChatHex("cf6a32", hex, sizeof(hex));
    AssertStrEq("a colour of the API", hex, "CF6A32");
    CopyRenownGlobalChatHex("team", hex, sizeof(hex));
    AssertStrEq("a word is no colour", hex, "");
    CopyRenownGlobalChatHex("FF4040\x01", hex, sizeof(hex));
    AssertStrEq("a longer value is no colour", hex, "");
    // The longest tag, title and name still leave room for the text.
    char longSource[RENOWN_GLOBAL_CHAT_SOURCE_BYTES + 1], longTitle[RENOWN_COSMETIC_TITLE_LENGTH], longName[RENOWN_GLOBAL_CHAT_NAME_BYTES + 1];
    for (int index = 0; index < RENOWN_GLOBAL_CHAT_NAME_BYTES; index++)
    {
        longName[index] = 'n';
        if (index < sizeof(longSource) - 1)
        {
            longSource[index] = 's';
        }
        if (index < sizeof(longTitle) - 1)
        {
            longTitle[index] = 't';
        }
    }
    FormatRenownGlobalChatHeader(longSource, longTitle, "CF6A32", "B8383B", longName, header, sizeof(header));
    AssertTrue("the longest header leaves room for the text", 1 + strlen(header) + RENOWN_GLOBAL_CHAT_PIECE_MIN <= RENOWN_GLOBAL_CHAT_MESSAGE_BYTES);
    AssertTrue("the longest header is not cut", StrContains(header, "n\x01 :  ") != -1);
    FormatRenownGlobalChatHeader(longSource, longTitle, "CF6A32", "B8383B", longName, header, sizeof(header), "4C6B22");
    AssertTrue("a second name colour takes no room from the text", 1 + strlen(header) + RENOWN_GLOBAL_CHAT_PIECE_MIN <= RENOWN_GLOBAL_CHAT_MESSAGE_BYTES);
    AssertTrue("nor does it cut the header", StrContains(header, "n\x01 :  ") != -1);

    // A failed poll is tried again later and later, up to a minute.
    AssertTrue("first retry after 5 s", RenownGlobalChatRetryDelay(1) == 5.0);
    AssertTrue("second retry after 10 s", RenownGlobalChatRetryDelay(2) == 10.0);
    AssertTrue("third retry after 20 s", RenownGlobalChatRetryDelay(3) == 20.0);
    AssertTrue("fourth retry after 40 s", RenownGlobalChatRetryDelay(4) == 40.0);
    AssertTrue("capped at a minute", RenownGlobalChatRetryDelay(5) == 60.0);
    AssertTrue("still a minute much later", RenownGlobalChatRetryDelay(500) == 60.0);
    AssertTrue("zero failures waits the least", RenownGlobalChatRetryDelay(0) == 5.0);

    // Lines are asked for only when somebody can read them.
    AssertTrue("a human is here", ShouldRenownGlobalChatPoll(true, 1, false));
    AssertFalse("nobody connected", ShouldRenownGlobalChatPoll(true, 0, false));
    AssertFalse("a request is out", ShouldRenownGlobalChatPoll(true, 3, true));
    AssertFalse("renown_global_chat 0", ShouldRenownGlobalChatPoll(false, 3, false));

    // A map change keeps the place in the chat; an empty server loses it.
    AssertTrue("a map change asks for the lines since", IsRenownGlobalChatLastFresh(1060.0, 1000.0));
    AssertTrue("so does a poll after a timeout and the longest wait", IsRenownGlobalChatLastFresh(1000.0 + float(RENOWN_GLOBAL_CHAT_POLL_TIMEOUT) + RENOWN_GLOBAL_CHAT_RETRY_MAX, 1000.0));
    AssertFalse("an empty server starts from the newest line", IsRenownGlobalChatLastFresh(1200.0, 1000.0));

    // One line at a time per merc, with a short gap.
    AssertTrue("the first line", CanRenownGlobalChatSend(false, 10.0, 0.0));
    AssertFalse("the last line is not answered yet", CanRenownGlobalChatSend(true, 10.0, 0.0));
    AssertFalse("inside the gap", CanRenownGlobalChatSend(false, 10.0, 10.5));
    AssertTrue("after the gap", CanRenownGlobalChatSend(false, 11.0, 10.5));

    // A merc's public chat goes to the site; team chat and commands do not.
    AssertTrue("public chat", ShouldRenownRelayChat("say", "gg all"));
    AssertFalse("team chat", ShouldRenownRelayChat("say_team", "push left"));
    AssertFalse("a !command", ShouldRenownRelayChat("say", "!renown"));
    AssertFalse("a silent /command", ShouldRenownRelayChat("say", "/g hello"));
    AssertFalse("admin chat", ShouldRenownRelayChat("say", "@admins help"));
    AssertFalse("nothing to say", ShouldRenownRelayChat("say", ""));

    TestRenownGlobalChatGag();
}

// A gagged merc's global line is refused; an ungagged one's is not.
void TestRenownGlobalChatGag()
{
    int merc = CreateFakeClient("Renown Test Merc Gag");
    bool ready = merc > 0 && IsClientInGame(merc) && LibraryExists("basecomm");
    bool before, gagged, after;
    if (ready)
    {
        before = IsRenownGagged(merc);
        BaseComm_SetClientGag(merc, true);
        gagged = IsRenownGagged(merc);
        BaseComm_SetClientGag(merc, false);
        after = IsRenownGagged(merc);
    }
    if (merc > 0 && IsClientInGame(merc))
    {
        KickClientEx(merc, "Renown test");
    }
    AssertTrue("a merc stand-in joined and basecomm runs", ready);
    AssertFalse("nobody starts gagged", before);
    AssertTrue("a gagged merc is refused", gagged);
    AssertFalse("an ungagged merc may write again", after);
}
#endif
