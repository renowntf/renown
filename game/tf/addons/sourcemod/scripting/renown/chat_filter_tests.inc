#if defined _RENOWN_CHAT_FILTER_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CHAT_FILTER_TESTS_INCLUDED

// Chat filter: unit tests (test build only, run from tests.inc).
// Included from chat_filter.inc.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_ChatFilter()
{
    char plain[RENOWN_CHAT_LENGTH], tag[RENOWN_CHAT_FILTER_TAG], rest[RENOWN_CHAT_LENGTH], line[RENOWN_CHAT_LENGTH];

    // Colour bytes and SourceMod's line break go.
    StripRenownChatColors("\x01\x07FFD700[AOT]\x01 Wave won.\n", plain, sizeof(plain));
    AssertStrEq("colours stripped", plain, "[AOT] Wave won.");
    StripRenownChatColors("\x08FFFFFFFFhi\x03 there", plain, sizeof(plain));
    AssertStrEq("alpha colour stripped", plain, "hi there");

    // Tags.
    AssertTrue("tag found", SplitRenownChatTag("[BotManager] Bot lineup changed", tag, sizeof(tag), rest, sizeof(rest)));
    AssertStrEq("tag", tag, "BotManager");
    AssertStrEq("rest", rest, "Bot lineup changed");
    AssertFalse("no tag on a Renown line", SplitRenownChatTag("Every credit you pick up is XP", tag, sizeof(tag), rest, sizeof(rest)));
    AssertFalse("an unclosed bracket is no tag", SplitRenownChatTag("[oops", tag, sizeof(tag), rest, sizeof(rest)));

    // Quiet tags: BotManager and debug function names.
    AssertTrue("BotManager is internal", IsRenownChatQuietTag("BotManager"));
    AssertTrue("a timer tag is internal", IsRenownChatQuietTag("Timer_PlayerSpawn"));
    AssertTrue("a function tag is internal", IsRenownChatQuietTag("OnTerritoryLost"));
    AssertFalse("AOT is not", IsRenownChatQuietTag("AOT"));
    AssertFalse("SM is not", IsRenownChatQuietTag("SM"));
    AssertTrue("the untagged lineup note is internal", IsRenownChatQuietLine("Jun is choosing the current bot team lineup."));
    AssertFalse("a bot's banter is not", IsRenownChatQuietLine("Heavy Bot : you took my name"));
    AssertFalse("a Renown line is not", IsRenownChatQuietLine("Renown Wave 3 cleared"));
    // One log line for a note sent to every player, or rebuilt many times (#286).
    AssertFalse("a new note is logged", IsRenownChatNoteRepeat("[BotManager] Bot lineup changed (test 286)"));
    AssertTrue("the same note right after is not", IsRenownChatNoteRepeat("[BotManager] Bot lineup changed (test 286)"));
    AssertFalse("another note is logged", IsRenownChatNoteRepeat("[BotManager] Use command !viewbotlineup (test 286)"));

    // The lines from the screenshot.
    AssertEq("AOT join line rewritten", RewriteRenownChatLine("AOT", "Attack with the robots: type !blu to join BLU, !red to defend again.", line, sizeof(line)), 1);
    AssertStrEq("AOT join line", line, "{cmd}!blu{reset} to play the robots, {cmd}!red{reset} to defend");
    AssertEq("lineup note is log only", RewriteRenownChatLine("BotManager", "Bot lineup changed", line, sizeof(line)), -1);
    AssertEq("ready gate is a player line", RewriteRenownChatLine("BotManager", "More players are required.", line, sizeof(line)), 1);
    AssertStrEq("ready gate", line, "Need more players to start the wave");

    // Groups fill in; text from the other plugin cannot add a colour.
    RewriteRenownChatLine("AOT", "RED readies up and starts the wave: 2 of 4 RED players are ready.", line, sizeof(line));
    AssertStrEq("ready count", line, "RED starts the wave: {value}2 of 4{reset} ready");
    RewriteRenownChatLine("AOT", "{cmd}x switched the mission to Gate {red}.", line, sizeof(line));
    AssertStrEq("braces cleaned", line, "Mission now {value}Gate (red)");
    RewriteRenownChatLine("AOT", "The mission vote failed: 40% yes, 60% needed.", line, sizeof(line));
    AssertStrEq("vote failed", line, "Vote failed: {value}40% yes{reset}, 60% needed");
    AssertEq("AOT debug route is log only", RewriteRenownChatLine("AOT", "Tank route on Upward: a, 12 nodes, 4000 units; 1 Tanks out", line, sizeof(line)), -1);

    // An unknown tag keeps its words, without the period.
    AssertEq("SM line restyled", RewriteRenownChatLine("SM", "Changing map to mvm_decoy.", line, sizeof(line)), 0);
    AssertStrEq("SM words kept", line, "Changing map to mvm_decoy");
    strcopy(line, sizeof(line), "Wait...");
    TrimRenownChatPeriod(line);
    AssertStrEq("ellipsis kept", line, "Wait...");

    // Every rewrite fits one chat line with the tag (49 characters of text).
    for (int index = 0; index < sizeof(g_RenownChatRewrites); index++)
    {
        char prepared[RENOWN_CHAT_LENGTH], shown[RENOWN_CHAT_LENGTH], name[64];
        RenownChatPrepareFormat(g_RenownChatRewrites[index][2], prepared, sizeof(prepared), true);
        StripRenownChatColors(prepared, shown, sizeof(shown));
        ReplaceString(shown, sizeof(shown), "$1", "Gate Crash Hard");
        ReplaceString(shown, sizeof(shown), "$2", "4");
        FormatEx(name, sizeof(name), "rewrite %d fits one line", index);
        AssertTrue(name, strlen(shown) <= 49);
    }
}
#endif
