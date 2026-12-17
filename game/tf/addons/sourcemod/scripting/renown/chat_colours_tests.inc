#if defined _RENOWN_CHAT_COLOURS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CHAT_COLOURS_TESTS_INCLUDED

// Reward and token lines in TF2's colours (renown_colours.inc, written from
// game-data tf2-colours.ts): unit tests, test build only, run from tests.inc.
// Included from drops.inc. Each line is also printed to the server console
// as "[RENOWN CHAT] ...", its colours as {#RRGGBB}.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_ChatColours()
{
    char line[RENOWN_CHAT_LENGTH];
    // A Freelance token in Freelance blue, then back to the chat colour.
    FormatRenownTokenPickup(Drop_ClassToken, view_as<int>(TokenTier_Freelance), 0, line, sizeof(line), true);
    RenownChatEcho(line);
    AssertStrEq("Freelance token line is Freelance blue", line, "+1 \x075E98D9Freelance Scout class token\x01");
    AssertStrEq("Freelance blue is the wiki's #5E98D9", RENOWN_GRADE_FREELANCE, "\x075E98D9");
    FormatRenownTokenPickup(Drop_ClassToken, view_as<int>(TokenTier_Freelance), 0, line, sizeof(line), false);
    AssertStrEq("plain Freelance token line", line, "+1 Freelance Scout class token");
    // Every tier in its own grade.
    FormatRenownTokenPickup(Drop_WeaponToken, view_as<int>(TokenTier_Mercenary), 2, line, sizeof(line), true);
    RenownChatEcho(line);
    AssertTrue("Mercenary token line is Mercenary blue", StrContains(line, RENOWN_GRADE_MERCENARY) == 3);
    FormatRenownTokenPickup(Drop_ClassToken, view_as<int>(TokenTier_Commando), 4, line, sizeof(line), true);
    RenownChatEcho(line);
    AssertTrue("Commando token line is Commando purple", StrContains(line, RENOWN_GRADE_COMMANDO) == 3);
    FormatRenownTokenPickup(Drop_ClassToken, view_as<int>(TokenTier_Elite), 8, line, sizeof(line), true);
    RenownChatEcho(line);
    AssertTrue("Elite token line is Elite red", StrContains(line, RENOWN_GRADE_ELITE) == 3);
    // No reward line is the generic highlight green.
    char prepared[RENOWN_CHAT_LENGTH];
    RenownChatPrepareFormat("{xp}+%d XP{reset} {item}+%d Australium bars{reset} {title}%s{reset}", prepared, sizeof(prepared), true);
    Format(line, sizeof(line), prepared, 250, 5, "Mann Co. Regular");
    RenownChatEcho(line);
    AssertTrue("XP in Unique gold", StrContains(line, "\x07FFD700+250 XP") != -1);
    AssertTrue("Australium bars in Unique gold", StrContains(line, "\x07FFD700+5 Australium bars") != -1);
    AssertTrue("a title in Strange", StrContains(line, "\x07CF6A32Mann Co. Regular") != -1);
    AssertEq("no generic green", StrContains(line, RENOWN_CHAT_VALUE), -1);
    // Plain where colour cannot show: every token is gone.
    RenownChatPrepareFormat("{freelance}{unique}{titan}{xp}{collectors}x", prepared, sizeof(prepared), false);
    AssertStrEq("plain strips the colour tokens", prepared, "x");
}
#endif
