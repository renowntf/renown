#if defined _RENOWN_COOKIE_NAMES_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_COOKIE_NAMES_TESTS_INCLUDED

// Cookie names: unit tests, test build only, run from tests.inc. Included
// from database.inc.

#if defined RENOWN_TESTS
#include <testing>

// SourceMod lists a cookie by the 29 characters it saves, and a merc's saved
// values come back only when that name finds the cookie again (#262).
public void RenownTest_CookieNames()
{
    Handle iterator = GetCookieIterator();
    char name[64], description[8];
    CookieAccess access;
    int checked = 0;
    while (ReadCookieIterator(iterator, name, sizeof(name), access, description, sizeof(description)))
    {
        if (StrContains(name, "renown_") != 0) continue;
        AssertTrue(name, RenownTestCookieFound(name));
        checked++;
    }
    delete iterator;
    // 36 class tokens, 12 weapon tokens and the old Secondary one at least.
    AssertTrue("every token cookie is listed", checked >= 49);
    // The four Secondary tiers are four cookies, not one.
    AssertTrue("Freelance Secondary", RenownTestCookieFound("renown_weapon_token_sec_freel"));
    AssertTrue("Mercenary Secondary", RenownTestCookieFound("renown_weapon_token_sec_merce"));
    AssertTrue("Commando Secondary", RenownTestCookieFound("renown_weapon_token_sec_comma"));
    AssertTrue("Elite Secondary", RenownTestCookieFound("renown_weapon_token_sec_elite"));
    // The names saved before the fix load again: the cut name is the name.
    AssertTrue("Freelance Scout", RenownTestCookieFound("renown_class_token_scout_free"));
    AssertTrue("Commando Engineer", RenownTestCookieFound("renown_class_token_engineer_c"));
    AssertTrue("Mercenary Primary", RenownTestCookieFound("renown_weapon_token_primary_m"));
    AssertTrue("Golden Finish shop spell", RenownTestCookieFound("renown_spell_shop_golden_fini"));
    AssertFalse("no full-length name", RenownTestCookieFound("renown_class_token_scout_freelance"));
}

bool RenownTestCookieFound(const char[] name)
{
    Cookie found = Cookie.Find(name);
    bool ok = found != null;
    delete found;
    return ok;
}
#endif
