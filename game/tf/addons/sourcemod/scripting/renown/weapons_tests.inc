#if defined _RENOWN_WEAPONS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_TESTS_INCLUDED

// Weapon mastery: unit tests (RENOWN_TESTS builds only).
// Included from weapons.inc.

// ---- Tests ------------------------------------------------------------------

#if defined RENOWN_TESTS
#include <testing>

#define RENOWN_WM_TEST_STEAMID "76561198000000001"
#define RENOWN_WM_TEST_STEAMID_2 "76561198000000002"

void ExpectRenownWeaponCount(const char[] text, int record, int defindex, int counter, int expected, bool sent = false)
{
    AssertEq(text, GetRenownWeaponCount(record, defindex, counter, sent), expected);
}

static void DeleteRenownKeptWeaponTestRows()
{
    char query[256];
    FormatEx(query, sizeof(query), "DELETE FROM weapon_strikes WHERE steam_id IN ('%s', '%s');", RENOWN_WM_TEST_STEAMID, RENOWN_WM_TEST_STEAMID_2);
    SQL_FastQuery(g_Database, query);
    SQL_FastQuery(g_Database, "DELETE FROM weapon_reports WHERE report_id = 'renown-test-1';");
}

static bool HasRenownKeptWeaponTestReport()
{
    DBResultSet result = SQL_Query(g_Database, "SELECT 1 FROM weapon_reports WHERE report_id = 'renown-test-1';");
    if (result == null)
    {
        return false;
    }
    bool found = SQL_FetchRow(result);
    delete result;
    return found;
}

// A rank named while its merc is away waits and is paid once, also after a
// plugin reload (#459). The stand-in merc is paid for a Steam ID no merc has.
static void TestRenownKeptWeaponStrikes()
{
    AssertTrue("the database is there", g_Database != null);
    int merc = CreateRenownExpTestMerc("Ranks");
    AssertTrue("a stand-in merc", merc > 0);
    DeleteRenownKeptWeaponTestRows();
    SetCookieInt(merc, g_CookieCareerXp, 0);

    // The answer comes with nobody here.
    bool kept = KeepRenownWeaponStrike(RENOWN_WM_TEST_STEAMID, "weapon:direct-hit:3", "Direct Hit III: Trusted", "", 300);
    bool keptTitle = KeepRenownWeaponStrike(RENOWN_WM_TEST_STEAMID, "arms:it's", "Merc's Armorer", "Armorer", 200);
    int paidAway = PayKeptRenownWeaponStrikes(-1, RENOWN_WM_TEST_STEAMID);
    // Another merc in the same slot gets nothing of it.
    int paidOther = PayKeptRenownWeaponStrikes(merc, RENOWN_WM_TEST_STEAMID_2);
    int xpBefore = GetCookieInt(merc, g_CookieCareerXp);
    // The merc is back after a plugin reload: the marks in memory are gone.
    g_WeaponMasteryPaid.Clear();
    int paidBack = PayKeptRenownWeaponStrikes(merc, RENOWN_WM_TEST_STEAMID);
    int xpBack = GetCookieInt(merc, g_CookieCareerXp);
    // The same answer again, after one more reload.
    g_WeaponMasteryPaid.Clear();
    KeepRenownWeaponStrike(RENOWN_WM_TEST_STEAMID, "weapon:direct-hit:3", "Direct Hit III: Trusted", "", 300);
    int paidAgain = PayKeptRenownWeaponStrikes(merc, RENOWN_WM_TEST_STEAMID);
    int xpAgain = GetCookieInt(merc, g_CookieCareerXp);

    // A report with no answer is found after the next plugin start only.
    KeepRenownWeaponReport("renown-test-1", g_WeaponMasteryBootStamp + 1);
    bool reportKept = HasRenownKeptWeaponTestReport();
    char oldReport[48];
    bool reportFound = FindRenownOldWeaponReport(g_WeaponMasteryBootStamp, oldReport, sizeof(oldReport));
    ForgetRenownWeaponReport("renown-test-1");
    bool reportGone = !HasRenownKeptWeaponTestReport();

    // Everything back first: a failed check ends the suite.
    DeleteRenownKeptWeaponTestRows();
    g_WeaponMasteryPaid.Clear();
    SetCookieInt(merc, g_CookieCareerXp, 0);
    SetCookieInt(merc, g_CookieSeasonXp, 0);
    ResetRenownBarsClient(merc);
    DropRenownExpTestMerc(merc);

    AssertTrue("a rank is kept", kept);
    AssertTrue("a rank with a quote is kept", keptTitle);
    AssertEq("nobody here: nothing paid", paidAway, 0);
    AssertEq("another merc: nothing paid", paidOther, 0);
    AssertEq("and no XP", xpBefore, 0);
    AssertEq("both ranks are paid when the merc is back", paidBack, 2);
    AssertEq("with their XP", xpBack, 500);
    AssertEq("the same answer after a reload pays nothing", paidAgain, 0);
    AssertEq("and adds no XP", xpAgain, 500);
    AssertTrue("a sent report is kept", reportKept);
    AssertTrue("an old report is found", reportFound);
    AssertTrue("an answered report is gone", reportGone);
}

// Uses the real records: a test build is never a live server.
public void RenownTest_WeaponMastery()
{
    ResetRenownWeaponRecords();
    int savedMuted = g_WeaponMasteryMutedUntil;

    // The table.
    AssertEq("the table has every roster index", RENOWN_WEAPON_DEFINDEX_COUNT, sizeof(g_RenownWeaponDefindexes));
    bool sorted = true;
    for (int index = 1; index < RENOWN_WEAPON_DEFINDEX_COUNT; index++)
    {
        if (g_RenownWeaponDefindexes[index] <= g_RenownWeaponDefindexes[index - 1])
        {
            sorted = false;
        }
    }
    AssertTrue("the table is sorted", sorted);
    AssertTrue("at least 160 indexes", RENOWN_WEAPON_DEFINDEX_COUNT >= 160);
    AssertTrue("Rocket Launcher (18) counts", IsRenownWeaponDefindex(18));
    AssertTrue("Festive Rocket Launcher (658) counts", IsRenownWeaponDefindex(658));
    AssertTrue("Direct Hit (127) counts", IsRenownWeaponDefindex(127));
    AssertTrue("Bat (0) counts", IsRenownWeaponDefindex(0));
    AssertTrue("the first index counts", IsRenownWeaponDefindex(g_RenownWeaponDefindexes[0]));
    AssertTrue("the last index counts", IsRenownWeaponDefindex(g_RenownWeaponDefindexes[RENOWN_WEAPON_DEFINDEX_COUNT - 1]));
    AssertTrue("a Soldier's stock Shotgun (10) counts", IsRenownWeaponDefindex(10));
    AssertTrue("a Scout's stock Pistol (23) counts", IsRenownWeaponDefindex(23));
    AssertEq("a Soldier's Frying Pan is the Shovel", GetRenownWeaponDefindexOfClass(264, TFClass_Soldier), 6);
    AssertEq("a Heavy's Frying Pan is the Fists", GetRenownWeaponDefindexOfClass(264, TFClass_Heavy), 5);
    AssertEq("a Spy's Saxxy is the Knife", GetRenownWeaponDefindexOfClass(423, TFClass_Spy), 4);
    AssertEq("an Engineer's Necro Smasher is the Wrench", GetRenownWeaponDefindexOfClass(1123, TFClass_Engineer), 7);
    AssertEq("a Scout's Frying Pan is the Bat", GetRenownWeaponDefindexOfClass(264, TFClass_Scout), 0);
    AssertEq("any other weapon stays itself", GetRenownWeaponDefindexOfClass(18, TFClass_Soldier), 18);
    AssertEq("no class: it stays itself", GetRenownWeaponDefindexOfClass(264, TFClass_Unknown), 264);
    AssertFalse("Bill's Hat (126) does not count", IsRenownWeaponDefindex(126));
    AssertFalse("Ghastly Gibus (116) does not count", IsRenownWeaponDefindex(116));
    AssertFalse("-1 does not count", IsRenownWeaponDefindex(-1));
    AssertFalse("past the last index does not count", IsRenownWeaponDefindex(g_RenownWeaponDefindexes[RENOWN_WEAPON_DEFINDEX_COUNT - 1] + 1));

    // A giant destroyed by a full crit from the Rocket Launcher, with the
    // Shotgun, the Shovel, the Buff Banner and a hat in the loadout.
    int record = FindOrAddRenownWeaponRecord(RENOWN_WM_TEST_STEAMID);
    AssertTrue("a record for a Steam ID", record != -1);
    AssertEq("the same record again", FindOrAddRenownWeaponRecord(RENOWN_WM_TEST_STEAMID), record);
    int loadout[6] = { 18, 199, 6, 129, 126, 18 };
    CountRenownWeaponKill(record, 18, true, 2, 0, false, loadout, sizeof(loadout));
    ExpectRenownWeaponCount("kill: kills", record, 18, RENOWN_WM_KILLS, 1);
    ExpectRenownWeaponCount("kill: giants", record, 18, RENOWN_WM_GIANTS, 1);
    ExpectRenownWeaponCount("kill: crits", record, 18, RENOWN_WM_CRITS, 1);
    ExpectRenownWeaponCount("kill: no headshot", record, 18, RENOWN_WM_HEADSHOTS, 0);
    ExpectRenownWeaponCount("kill: worn once, though listed twice", record, 18, RENOWN_WM_WORN, 1);
    ExpectRenownWeaponCount("kill: worn giants", record, 18, RENOWN_WM_WORN_GIANTS, 1);
    ExpectRenownWeaponCount("worn: Shotgun", record, 199, RENOWN_WM_WORN, 1);
    ExpectRenownWeaponCount("worn: Shotgun giants", record, 199, RENOWN_WM_WORN_GIANTS, 1);
    ExpectRenownWeaponCount("worn: Shotgun has no kill", record, 199, RENOWN_WM_KILLS, 0);
    ExpectRenownWeaponCount("worn: Shovel", record, 6, RENOWN_WM_WORN, 1);
    ExpectRenownWeaponCount("worn: Buff Banner", record, 129, RENOWN_WM_WORN, 1);
    ExpectRenownWeaponCount("worn: no hat", record, 126, RENOWN_WM_WORN, 0);

    // A small robot, a mini-crit from the Festive Rocket Launcher: its own index.
    CountRenownWeaponKill(record, 658, false, 1, 0, false, loadout, 0);
    ExpectRenownWeaponCount("Festive: kills", record, 658, RENOWN_WM_KILLS, 1);
    ExpectRenownWeaponCount("Festive: a mini-crit counts", record, 658, RENOWN_WM_CRITS, 1);
    ExpectRenownWeaponCount("Festive: no giant", record, 658, RENOWN_WM_GIANTS, 0);
    ExpectRenownWeaponCount("Festive: not the Rocket Launcher", record, 18, RENOWN_WM_KILLS, 1);

    // Headshots, backstabs, busters, and no crit.
    CountRenownWeaponKill(record, 14, false, 0, RENOWN_WM_CUSTOM_HEADSHOT, false, loadout, 0);
    CountRenownWeaponKill(record, 14, false, 0, RENOWN_WM_CUSTOM_HEADSHOT_DECAPITATION, false, loadout, 0);
    CountRenownWeaponKill(record, 14, true, 0, 0, true, loadout, 0);
    ExpectRenownWeaponCount("Sniper Rifle: kills", record, 14, RENOWN_WM_KILLS, 3);
    ExpectRenownWeaponCount("Sniper Rifle: headshots 1 and 51", record, 14, RENOWN_WM_HEADSHOTS, 2);
    ExpectRenownWeaponCount("Sniper Rifle: no crits", record, 14, RENOWN_WM_CRITS, 0);
    ExpectRenownWeaponCount("Sniper Rifle: a Sentry Buster", record, 14, RENOWN_WM_BUSTERS, 1);
    ExpectRenownWeaponCount("Sniper Rifle: the Buster is a giant", record, 14, RENOWN_WM_GIANTS, 1);
    CountRenownWeaponKill(record, 4, false, 2, RENOWN_WM_CUSTOM_BACKSTAB, false, loadout, 0);
    ExpectRenownWeaponCount("Knife: a backstab", record, 4, RENOWN_WM_BACKSTABS, 1);
    ExpectRenownWeaponCount("Knife: no headshot", record, 4, RENOWN_WM_HEADSHOTS, 0);

    // A kill with no known weapon still counts for the loadout.
    CountRenownWeaponKill(record, -1, false, 0, 0, false, loadout, sizeof(loadout));
    ExpectRenownWeaponCount("no weapon: worn still counts", record, 199, RENOWN_WM_WORN, 2);
    ExpectRenownWeaponCount("no weapon: worn giants do not", record, 199, RENOWN_WM_WORN_GIANTS, 1);
    CountRenownWeaponKill(record, 126, false, 0, 0, false, loadout, 0);
    ExpectRenownWeaponCount("a hat gets no kill", record, 126, RENOWN_WM_KILLS, 0);

    // Healing, charges, Tank damage, a clear.
    AddRenownWeaponCount(record, 29, RENOWN_WM_HEALING, 120);
    AddRenownWeaponCount(record, 29, RENOWN_WM_HEALING, 30);
    AddRenownWeaponCount(record, 29, RENOWN_WM_HEALING, 0);
    AddRenownWeaponCount(record, 29, RENOWN_WM_HEALING, -5);
    AddRenownWeaponCount(record, 29, RENOWN_WM_CHARGES, 1);
    AddRenownWeaponCount(record, 126, RENOWN_WM_HEALING, 50);
    ExpectRenownWeaponCount("Medi Gun: healing", record, 29, RENOWN_WM_HEALING, 150);
    ExpectRenownWeaponCount("Medi Gun: a charge", record, 29, RENOWN_WM_CHARGES, 1);
    ExpectRenownWeaponCount("a hat heals nothing", record, 126, RENOWN_WM_HEALING, 0);
    AddRenownWeaponCount(record, 18, RENOWN_WM_TANK_DAMAGE, 540);
    ExpectRenownWeaponCount("Rocket Launcher: Tank damage", record, 18, RENOWN_WM_TANK_DAMAGE, 540);
    CountRenownWeaponClear(record, loadout, sizeof(loadout));
    ExpectRenownWeaponCount("clear: Rocket Launcher once", record, 18, RENOWN_WM_CLEARS, 1);
    ExpectRenownWeaponCount("clear: Buff Banner", record, 129, RENOWN_WM_CLEARS, 1);
    ExpectRenownWeaponCount("clear: no hat", record, 126, RENOWN_WM_CLEARS, 0);

    // A count is held to four reports' worth.
    AddRenownWeaponCount(record, 15, RENOWN_WM_KILLS, 100000);
    ExpectRenownWeaponCount("a count is held to 4 caps", record, 15, RENOWN_WM_KILLS, 6000);

    // The report: staged, kept on failure under the same id, emptied on 2xx.
    AssertTrue("a report is staged", StageRenownWeaponReport());
    int serial = g_WeaponMasteryReportSerial;
    char reportId[48];
    strcopy(reportId, sizeof(reportId), g_WeaponMasteryReportId);
    AssertTrue("the report has a number", serial != 0);
    ExpectRenownWeaponCount("staged: kills in the report", record, 18, RENOWN_WM_KILLS, 1, true);
    ExpectRenownWeaponCount("staged: nothing left unreported", record, 18, RENOWN_WM_KILLS, 0);
    ExpectRenownWeaponCount("staged: one cap of kills goes", record, 15, RENOWN_WM_KILLS, 1500, true);
    ExpectRenownWeaponCount("staged: the rest waits", record, 15, RENOWN_WM_KILLS, 4500);
    CountRenownWeaponKill(record, 18, false, 0, 0, false, loadout, 0);
    ExpectRenownWeaponCount("a kill while the report is out waits apart", record, 18, RENOWN_WM_KILLS, 1);

    AssertEq("HTTP 500 keeps the report", FinishRenownWeaponReport(serial, 500), RENOWN_WM_ANSWER_KEPT);
    ExpectRenownWeaponCount("500: the report still has the kill", record, 18, RENOWN_WM_KILLS, 1, true);
    AssertEq("500: the same report waits", g_WeaponMasteryReportSerial, serial);
    AssertTrue("500: it is staged again", StageRenownWeaponReport());
    AssertStrEq("500: it goes again under the same id", g_WeaponMasteryReportId, reportId);
    ExpectRenownWeaponCount("500: the new kill is not in it", record, 18, RENOWN_WM_KILLS, 1, true);
    AssertEq("no answer (status 0) keeps it", FinishRenownWeaponReport(serial, 0), RENOWN_WM_ANSWER_KEPT);
    AssertEq("404 keeps it", FinishRenownWeaponReport(serial, 404), RENOWN_WM_ANSWER_KEPT);
    ExpectRenownWeaponCount("404: the report still has the kill", record, 18, RENOWN_WM_KILLS, 1, true);
    g_WeaponMasteryMutedUntil = savedMuted;
    AssertEq("an answer to another report is ignored", FinishRenownWeaponReport(serial + 1, 200), RENOWN_WM_ANSWER_STALE);
    ExpectRenownWeaponCount("ignored: the report still has the kill", record, 18, RENOWN_WM_KILLS, 1, true);
    AssertEq("200 empties the report", FinishRenownWeaponReport(serial, 200), RENOWN_WM_ANSWER_ACCEPTED);
    AssertEq("200: no report waits", g_WeaponMasteryReportSerial, 0);
    ExpectRenownWeaponCount("200: the report is empty", record, 18, RENOWN_WM_KILLS, 0, true);
    ExpectRenownWeaponCount("200: the kill made meanwhile stays", record, 18, RENOWN_WM_KILLS, 1);
    AssertEq("the same answer twice does nothing", FinishRenownWeaponReport(serial, 200), RENOWN_WM_ANSWER_STALE);

    AssertTrue("the next report is staged", StageRenownWeaponReport());
    AssertFalse("the next report has a new id", StrEqual(g_WeaponMasteryReportId, reportId));
    AssertEq("400 drops it", FinishRenownWeaponReport(g_WeaponMasteryReportSerial, 400), RENOWN_WM_ANSWER_DROPPED);
    AssertEq("400: no report waits", g_WeaponMasteryReportSerial, 0);
    AssertTrue("the rest of the held kills go next", StageRenownWeaponReport());
    serial = g_WeaponMasteryReportSerial;
    int dropped = RENOWN_WM_ANSWER_KEPT;
    for (int attempt = 0; attempt <= RENOWN_WM_MAX_TRIES && dropped == RENOWN_WM_ANSWER_KEPT; attempt++)
    {
        dropped = FinishRenownWeaponReport(serial, attempt % 2 == 0 ? 0 : 409);
    }
    AssertEq("a report stays however long the API is away", dropped, RENOWN_WM_ANSWER_KEPT);
    for (int attempt = 0; attempt < RENOWN_WM_MAX_TRIES && dropped == RENOWN_WM_ANSWER_KEPT; attempt++)
    {
        dropped = FinishRenownWeaponReport(serial, 503);
    }
    AssertEq("one the API fails on each time is dropped after the last try", dropped, RENOWN_WM_ANSWER_DROPPED);
    g_WeaponMasteryErrorLoggedAt = 0;
    ResetRenownWeaponRecords();

    // At most 24 weapons per merc and report: the biggest go first.
    record = FindOrAddRenownWeaponRecord(RENOWN_WM_TEST_STEAMID);
    for (int index = 0; index < 30; index++)
    {
        AddRenownWeaponCount(record, g_RenownWeaponDefindexes[index], RENOWN_WM_KILLS, index + 1);
    }
    AssertTrue("30 weapons: staged", StageRenownWeaponReport());
    int sent = 0;
    int waiting = 0;
    for (int index = 0; index < 30; index++)
    {
        if (GetRenownWeaponCount(record, g_RenownWeaponDefindexes[index], RENOWN_WM_KILLS, true) > 0)
        {
            sent++;
        }
        if (GetRenownWeaponCount(record, g_RenownWeaponDefindexes[index], RENOWN_WM_KILLS) > 0)
        {
            waiting++;
        }
    }
    AssertEq("30 weapons: 24 in the report", sent, 24);
    AssertEq("30 weapons: 6 wait", waiting, 6);
    ExpectRenownWeaponCount("30 weapons: the biggest goes", record, g_RenownWeaponDefindexes[29], RENOWN_WM_KILLS, 30, true);
    ExpectRenownWeaponCount("30 weapons: the 24th biggest goes", record, g_RenownWeaponDefindexes[6], RENOWN_WM_KILLS, 7, true);
    ExpectRenownWeaponCount("30 weapons: the smallest waits", record, g_RenownWeaponDefindexes[0], RENOWN_WM_KILLS, 1);
    ExpectRenownWeaponCount("30 weapons: the 6th smallest waits", record, g_RenownWeaponDefindexes[5], RENOWN_WM_KILLS, 6);
    AssertEq("30 weapons: accepted", FinishRenownWeaponReport(g_WeaponMasteryReportSerial, 204), RENOWN_WM_ANSWER_ACCEPTED);
    AssertTrue("30 weapons: the other 6 go next", StageRenownWeaponReport());
    ExpectRenownWeaponCount("30 weapons: the smallest in the next", record, g_RenownWeaponDefindexes[0], RENOWN_WM_KILLS, 1, true);
    ResetRenownWeaponRecords();

    // The body: only counts above 0, in the counters' order, two mercs.
    record = FindOrAddRenownWeaponRecord(RENOWN_WM_TEST_STEAMID);
    int second = FindOrAddRenownWeaponRecord(RENOWN_WM_TEST_STEAMID_2);
    AssertTrue("a second merc has their own record", second != -1 && second != record);
    AddRenownWeaponCount(record, 127, RENOWN_WM_KILLS, 2);
    AddRenownWeaponCount(record, 127, RENOWN_WM_GIANTS, 1);
    AddRenownWeaponCount(record, 127, RENOWN_WM_TANK_DAMAGE, 1200);
    AddRenownWeaponCount(second, 29, RENOWN_WM_HEALING, 300);
    AddRenownWeaponCount(second, 29, RENOWN_WM_CHARGES, 1);
    AssertTrue("body: staged", StageRenownWeaponReport());
    char body[1024], expected[1024];
    int players = BuildRenownWeaponReportBody("test \"server\"", body, sizeof(body));
    FormatEx(expected, sizeof(expected), "{\"serverId\":\"test \\\"server\\\"\",\"reportId\":\"%s\",\"counters\":20,\"players\":[{\"steamId\":\"%s\",\"weapons\":[{\"defindex\":127,\"kills\":2,\"giants\":1,\"tankDamage\":1200}]},{\"steamId\":\"%s\",\"weapons\":[{\"defindex\":29,\"healing\":300,\"charges\":1}]}]}", g_WeaponMasteryReportId, RENOWN_WM_TEST_STEAMID, RENOWN_WM_TEST_STEAMID_2);
    AssertEq("body: two mercs", players, 2);
    AssertStrEq("body: the JSON", body, expected);
    AssertEq("body: accepted", FinishRenownWeaponReport(g_WeaponMasteryReportSerial, 200), RENOWN_WM_ANSWER_ACCEPTED);
    AssertFalse("body: nothing waits after", HasRenownWeaponCounts());
    AssertFalse("nothing to stage: no report", StageRenownWeaponReport());
    AssertEq("nothing to stage: no number", g_WeaponMasteryReportSerial, 0);
    // A merc who left and has nothing waiting is let go.
    AssertEq("an idle record is freed", FindRenownWeaponRecord(RENOWN_WM_TEST_STEAMID), -1);
    ResetRenownWeaponRecords();

    // The chat lines.
    char line[256];
    FormatRenownWeaponStrike("Alice", "Direct Hit III: Trusted", "", 300, line, sizeof(line), false);
    AssertStrEq("a rank", line, "Alice's Direct Hit reached III: Trusted (+300 XP)");
    FormatRenownWeaponStrike("Alice", "Direct Hit V: Mastered", "Direct Hit Master", 1000, line, sizeof(line), false);
    AssertStrEq("a title", line, "Alice is now a Direct Hit Master (+1,000 XP)");
    FormatRenownWeaponStrike("Bob", "Armorer", "Armorer", 2500, line, sizeof(line), false);
    AssertStrEq("a title with a vowel", line, "Bob is now an Armorer (+2,500 XP)");
    FormatRenownWeaponStrike("Bob", "Mann Co. Arsenal", "Mann Co. Arsenal", 10000, line, sizeof(line), false);
    AssertStrEq("the last milestone", line, "Bob is now a Mann Co. Arsenal (+10,000 XP)");
    FormatRenownWeaponStrike("Bob", "Ali Baba's Wee Booties II: Broken In", "", 200, line, sizeof(line), false);
    AssertStrEq("a long weapon name", line, "Bob's Ali Baba's Wee Booties reached II: Broken In (+200 XP)");
    FormatRenownWeaponStrike("Bob", "Something", "", 0, line, sizeof(line), false);
    AssertStrEq("a name without a rank, no XP", line, "Bob reached Something");
    FormatRenownWeaponStrike("100%{value}", "Direct Hit I: Issued", "", 100, line, sizeof(line), false);
    AssertStrEq("a player name stays text", line, "100%{value}'s Direct Hit reached I: Issued (+100 XP)");
    FormatRenownWeaponStrike("Alice", "Direct Hit III: Trusted", "", 300, line, sizeof(line), true);
    AssertTrue("colored: has the value colour", StrContains(line, RENOWN_CHAT_VALUE) != -1);
    FormatRenownWeaponNumber(1234567, line, sizeof(line));
    AssertStrEq("1,234,567", line, "1,234,567");
    FormatRenownWeaponNumber(999, line, sizeof(line));
    AssertStrEq("999", line, "999");

    // Each rank is paid once per Steam ID.
    AssertTrue("a new rank is paid", MarkRenownWeaponStrikePaid("76561198000000003", "weapon:direct-hit:3"));
    AssertFalse("the same rank again is not", MarkRenownWeaponStrikePaid("76561198000000003", "weapon:direct-hit:3"));
    AssertTrue("another merc's rank is", MarkRenownWeaponStrikePaid("76561198000000004", "weapon:direct-hit:3"));
    AssertTrue("another rank is", MarkRenownWeaponStrikePaid("76561198000000003", "weapon:direct-hit:4"));
    AssertFalse("no merc here: nothing paid", PayRenownWeaponStrike(-1, "76561198000000005", "weapon:direct-hit:1", "Direct Hit I: Issued", "", 100));

    TestRenownKeptWeaponStrikes();

    // The switch.
    int savedSwitch = g_CvarWeaponMastery.IntValue;
    g_CvarWeaponMastery.SetInt(0);
    bool offActive = IsRenownWeaponMasteryActive();
    g_CvarWeaponMastery.SetInt(savedSwitch);
    AssertFalse("renown_weapon_mastery 0 turns it off", offActive);
}
#endif
