#if defined _RENOWN_ADVERTS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ADVERTS_TESTS_INCLUDED

// Chat adverts: unit tests (test build only, run from tests.inc).
// Included from adverts.inc.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_Adverts()
{
    bool lines[4] = { true, false, false, false };
    // The rotation walks the list and wraps.
    AssertEq("first line", NextRenownAdvertIndex(lines, 4, -1, true), 0);
    AssertEq("after the first", NextRenownAdvertIndex(lines, 4, 0, true), 1);
    AssertEq("wraps after the last", NextRenownAdvertIndex(lines, 4, 3, true), 0);
    AssertEq("an out-of-range last starts over", NextRenownAdvertIndex(lines, 4, 9, true), 0);
    // renown_adverts_alchemy 0 skips the Alchemy line.
    AssertEq("first line without Alchemy", NextRenownAdvertIndex(lines, 4, -1, false), 1);
    AssertEq("wraps past Alchemy", NextRenownAdvertIndex(lines, 4, 3, false), 1);
    bool onlyAlchemy[1] = { true };
    AssertEq("nothing left without Alchemy", NextRenownAdvertIndex(onlyAlchemy, 1, -1, false), -1);
    AssertEq("the one line repeats", NextRenownAdvertIndex(onlyAlchemy, 1, 0, true), 0);
    AssertEq("no lines", NextRenownAdvertIndex(lines, 0, -1, true), -1);

    // Gating: a human, no wave, the interval passed, the feature on.
    AssertTrue("due", IsRenownAdvertDue(true, 1, false, 300.0, 300.0));
    AssertFalse("before the interval", IsRenownAdvertDue(true, 1, false, 299.0, 300.0));
    AssertFalse("nobody connected", IsRenownAdvertDue(true, 0, false, 900.0, 300.0));
    AssertFalse("a wave is running", IsRenownAdvertDue(true, 3, true, 900.0, 300.0));
    AssertFalse("renown_adverts 0", IsRenownAdvertDue(false, 3, false, 900.0, 300.0));

    // Placeholders, and '%' made safe for the chat format string.
    char line[RENOWN_CHAT_LENGTH];
    FormatRenownAdvertLine("Host your own TF2 server: {value}{alchemy}{reset}", "https://renown.tf/", RENOWN_ADVERTS_ALCHEMY_URL, line, sizeof(line));
    AssertStrEq("the Alchemy line", line, "Host your own TF2 server: {value}alchemy.titan.tf/?utm_source=renown&utm_medium=renown-chat&utm_campaign=evergreen{reset}");
    FormatRenownAdvertLine("See {portal}/records", "https://renown.tf/", RENOWN_ADVERTS_ALCHEMY_URL, line, sizeof(line));
    AssertStrEq("the portal link", line, "See renown.tf/records");
    FormatRenownAdvertLine("100% {alchemy}", "", "http://a.example/x%20y", line, sizeof(line));
    AssertStrEq("percent signs doubled", line, "100%% a.example/x%%20y");

    // The calendar's line and its checks.
    char raw[RENOWN_ADVERTS_LINE];
    BuildRenownAdvertPromoLine("A server for Smissmas", raw, sizeof(raw));
    FormatRenownAdvertLine(raw, "https://renown.tf", "https://alchemy.titan.tf/?utm_source=renown&utm_medium=renown-chat&utm_campaign=smissmas-2026", line, sizeof(line));
    AssertStrEq("a tentpole line", line, "A server for Smissmas: {value}alchemy.titan.tf/?utm_source=renown&utm_medium=renown-chat&utm_campaign=smissmas-2026{reset}");
    AssertTrue("an https link", IsRenownAdvertUrl("https://alchemy.titan.tf/?a=b"));
    AssertFalse("not a web link", IsRenownAdvertUrl("javascript:alert(1)"));
    AssertFalse("a link with a space", IsRenownAdvertUrl("https://alchemy.titan.tf/ x"));
    char text[32];
    strcopy(text, sizeof(text), " Bad\x07Text ");
    CleanRenownAdvertText(text);
    AssertStrEq("control bytes in API text", text, "Bad Text");

    // The built-in list matches what the config ships.
    AssertEq("built-in flags per line", sizeof(g_RenownDefaultAdvertIsAlchemy), sizeof(g_RenownDefaultAdverts));
}
#endif
