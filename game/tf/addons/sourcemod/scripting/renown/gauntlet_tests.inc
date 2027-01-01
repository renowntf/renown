#if defined _RENOWN_GAUNTLET_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_TESTS_INCLUDED

// Unit tests of the Gauntlet (gauntlet*.inc), in a test build only
// (renown.sp includes this with RENOWN_TESTS). The parity suites read the
// fixtures tools/plugin-test-fixtures-gauntlet.ts writes from game-data:
// the perk catalog, 200 offer rolls, the run rules, the playlist ids and the
// stats.
//
//   gauntlet rules                    stars, boss waves, Spare
//                                     Parts, XP, names and numerals
//   gauntlet roll                     game-data's golden vector and the
//                                     roll's own rules over many seeds
//   gauntlet contracts                the plugin events' filter fields
//   gauntlet perks match game-data    every field of every perk, in order
//   gauntlet roll matches game-data   the same ids for the same 200 cases
//   gauntlet rules match game-data    defaults, stars and XP by depth
//   playlists and stats match game-data
//   gauntlet late perks, gauntlet late join (gauntlet_late_tests.inc)
//   gauntlet return                   a merc back in their run
//                                     (gauntlet_return_tests.inc)
//   gauntlet wave end                 every wave ends
//                                     (gauntlet_wave_end_tests.inc)
//   gauntlet mission names, gauntlet mission file
//                                     (gauntlet_mission_tests.inc)
//   workshop mission names, workshop mission file, workshop mission order,
//   workshop mission loaded
//                                     (player_mission_tests.inc)
//   a lost wave is kept, gauntlet report depth, gauntlet invalid run
//                                     (lost_wave_tests.inc)

void RunRenownGauntletTests()
{
    RunRenownTestSuite("gauntlet rules", RenownTest_GauntletRules);
    RunRenownTestSuite("gauntlet roll", RenownTest_GauntletRoll);
    RunRenownTestSuite("gauntlet contracts", RenownTest_GauntletContracts);
    RunRenownTestSuite("gauntlet perks match game-data", RenownTest_GauntletPerkParity);
    RunRenownTestSuite("gauntlet roll matches game-data", RenownTest_GauntletRollParity);
    RunRenownTestSuite("gauntlet rules match game-data", RenownTest_GauntletRuleParity);
    RunRenownTestSuite("playlists and stats match game-data", RenownTest_PlaylistStatParity);
    RunRenownTestSuite("gauntlet late perks", RenownTest_GauntletLatePerks);
    RunRenownTestSuite("gauntlet late join", RenownTest_GauntletLateJoin);
    RunRenownTestSuite("gauntlet return", RenownTest_GauntletReturn);
    RunRenownTestSuite("gauntlet wave end", RenownTest_GauntletWaveEnd);
    RunRenownTestSuite("gauntlet mission names", RenownTest_GauntletMissionNames);
    RunRenownTestSuite("gauntlet mission file", RenownTest_GauntletMissionFile);
    RunRenownTestSuite("workshop mission names", RenownTest_PlayerMissionNames);
    RunRenownTestSuite("workshop mission file", RenownTest_PlayerMissionFile);
    RunRenownTestSuite("workshop mission order", RenownTest_PlayerMissionOrder);
    RunRenownTestSuite("workshop mission loaded", RenownTest_PlayerMissionLoaded);
    RunRenownTestSuite("a lost wave is kept", RenownTest_LostWave);
    RunRenownTestSuite("gauntlet report depth", RenownTest_GauntletReportDepth);
    RunRenownTestSuite("gauntlet invalid run", RenownTest_GauntletInvalid);
}

public void RenownTest_GauntletRules()
{
    AssertEq("no waves, no stars", RenownGauntletStars(0), 0);
    AssertEq("4 waves, no star", RenownGauntletStars(4), 0);
    AssertEq("5 waves, 1 star", RenownGauntletStars(5), 1);
    AssertEq("24 waves, 4 stars", RenownGauntletStars(24), 4);
    AssertEq("25 waves, 5 stars", RenownGauntletStars(25), 5);
    AssertEq("90 waves, still 5 stars", RenownGauntletStars(90), 5);


    AssertTrue("wave 5 is a boss wave", RenownGauntletIsBossWave(5, 5));
    AssertTrue("wave 10 is a boss wave", RenownGauntletIsBossWave(10, 5));
    AssertFalse("wave 4 is not", RenownGauntletIsBossWave(4, 5));
    AssertFalse("wave 0 is not", RenownGauntletIsBossWave(0, 5));
    AssertFalse("no bosses at every 0", RenownGauntletIsBossWave(5, 0));

    AssertEq("3 parts, a wipe leaves 2", RenownGauntletPartsAfterWipe(3), 2);
    AssertEq("1 part, a wipe leaves 0", RenownGauntletPartsAfterWipe(1), 0);
    AssertEq("0 parts, a wipe restarts the wave and leaves 0", RenownGauntletPartsAfterWipe(0), 0);

    AssertEq("6 waves, 1 boss wave", RenownGauntletRunXp(6, 1, 120, 400), 1120);
    AssertEq("no waves", RenownGauntletRunXp(0, 0, 120, 400), 0);
    AssertEq("XP saturates", RenownGauntletRunXp(2147483647, 1, 120, 400), 2147483647);

    char text[96];
    FormatRenownPerkTitle(Perk_RapidFire, 2, text, sizeof(text));
    AssertStrEq("Rapid Fire II", text, "Rapid Fire II");
    FormatRenownPerkTitle(Perk_QuickHands, 3, text, sizeof(text));
    AssertStrEq("Quick Hands III", text, "Quick Hands III");
    FormatRenownPerkTitle(Perk_GlassCannon, 1, text, sizeof(text));
    AssertStrEq("an Unusual has no numeral", text, "Glass Cannon");
    FormatRenownPerkSummary(Perk_GlassCannon, text, sizeof(text));
    AssertStrEq("summary of two lines", text, "+35% damage, -30% max health");
    AssertTrue("a perk for every class fits a spy", IsRenownPerkForClass(Perk_SteadyAim, "spy"));
    AssertEq("Glass Cannon's health number", GetRenownPerkNumber(Perk_GlassCannon, 1), 30);
    AssertEq("a number past the last is 0", GetRenownPerkNumber(Perk_GlassCannon, 2), 0);
    AssertTrue("Phoenix's share", FloatAbs(GetRenownPerkShare(Perk_Phoenix, 2) - 0.5) < 0.001);
    float savedRise = g_GauntletPhoenixRiseUntil[1];
    g_GauntletPhoenixRiseUntil[1] = GetGameTime() + 1.0;
    AssertEq("a Phoenix rise starts at half health", GetRenownGauntletSpawnHealth(1, 250), 125);
    AssertEq("and never at none", GetRenownGauntletSpawnHealth(1, 1), 1);
    g_GauntletPhoenixRiseUntil[1] = 0.0;
    AssertEq("every other spawn is full", GetRenownGauntletSpawnHealth(1, 250), 250);
    g_GauntletPhoenixRiseUntil[1] = savedRise;
    AssertEq("perk id lookup", FindRenownPerk("second_wind"), view_as<int>(Perk_SecondWind));
    AssertEq("unknown perk", FindRenownPerk("nope"), -1);
    AssertTrue("the objective id", ParseRenownObjectiveId("gauntlet") == RenownObjective_Gauntlet);
}

public void RenownTest_GauntletRoll()
{
    // game-data's golden vector (gauntlet-data.md).
    int state = RenownGauntletRollSeed("srv1:run42", 7, 123456789);
    AssertEq("seed", state, 470166635);
    AssertEq("draw 1 of 100", RenownGauntletDraw(state, 100), 47);
    AssertEq("draw 2 of 100", RenownGauntletDraw(state, 100), 11);
    AssertEq("draw 3 of 100", RenownGauntletDraw(state, 100), 29);
    AssertEq("draw of 18", RenownGauntletDraw(state, 18), 11);
    int levels[Perk_Count];
    bool excluded[Perk_Count];
    int offers[RENOWN_GAUNTLET_OFFERS];
    AssertEq("three offers", RenownGauntletRollOffer("srv1:run42", 7, 123456789, levels, "soldier", false, excluded, offers), 3);
    AssertEq("golden offer 1", offers[0], view_as<int>(Perk_ScrapCollector));
    AssertEq("golden offer 2", offers[1], view_as<int>(Perk_GiantSlayer));
    AssertEq("golden offer 3", offers[2], view_as<int>(Perk_DeepPockets));

    AssertTrue("Unique after wave 3", RenownGauntletOfferQuality(3, 0) == PerkQuality_Unique);
    AssertTrue("Strange from wave 4", RenownGauntletOfferQuality(4, 24) == PerkQuality_Strange);
    AssertTrue("Unique at 25 on wave 4", RenownGauntletOfferQuality(4, 25) == PerkQuality_Unique);
    AssertTrue("Unusual from wave 8", RenownGauntletOfferQuality(8, 9) == PerkQuality_Unusual);
    AssertTrue("Strange at 34 on wave 8", RenownGauntletOfferQuality(8, 34) == PerkQuality_Strange);
    AssertTrue("Unique at 35 on wave 8", RenownGauntletOfferQuality(8, 35) == PerkQuality_Unique);

    // The roll's own rules over 300 runs and mercs: every case is checked,
    // and each rule is one check with the number of cases that broke it.
    int broken[6];
    char runId[32];
    for (int seed = 0; seed < 300; seed++)
    {
        FormatEx(runId, sizeof(runId), "mvm_test-%d", seed);
        int wave = 1 + seed % 12;
        for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
        {
            // Up to two Uniques at max and two excluded leave four to offer.
            levels[perk] = (seed + perk) % 5 == 0 ? g_RenownPerkMaxLevel[perk] : 0;
            excluded[perk] = seed % 2 == 0 && !IsRenownPerkUsableWithoutAttributes(view_as<RenownPerk>(perk));
        }
        bool boss = wave % 5 == 0;
        int count = RenownGauntletRollOffer(runId, wave, seed * 7919, levels, "medic", boss, excluded, offers);
        broken[0] += count == RENOWN_GAUNTLET_OFFERS ? 0 : 1;
        bool unusual = false;
        for (int slot = 0; slot < count; slot++)
        {
            int perk = offers[slot];
            broken[1] += levels[perk] < g_RenownPerkMaxLevel[perk] ? 0 : 1;
            broken[2] += excluded[perk] ? 1 : 0;
            for (int other = 0; other < slot; other++)
            {
                broken[3] += offers[other] == perk ? 1 : 0;
            }
            broken[4] += wave <= 3 && g_RenownPerkQuality[perk] != PerkQuality_Unique ? 1 : 0;
            unusual = unusual || g_RenownPerkQuality[perk] == PerkQuality_Unusual;
        }
        broken[5] += boss && !unusual ? 1 : 0;
    }
    AssertEq("300 offers of 3 perks", broken[0], 0);
    AssertEq("never a perk at its max level", broken[1], 0);
    AssertEq("never a perk the server cannot run", broken[2], 0);
    AssertEq("never the same perk twice in an offer", broken[3], 0);
    AssertEq("waves 1-3: Unique only", broken[4], 0);
    AssertEq("after a boss wave an Unusual is offered", broken[5], 0);
}

// The four perks only an attribute can do (IsRenownPerkUsable's list).
bool IsRenownPerkUsableWithoutAttributes(RenownPerk perk)
{
    return perk != Perk_QuickHands && perk != Perk_RapidFire && perk != Perk_DeepPockets && perk != Perk_Overheal;
}

public void RenownTest_GauntletContracts()
{
    char value[64];
    AssertTrue("boss field", ReadRenownPluginEventField("boss=1", "boss", value, sizeof(value)));
    AssertStrEq("boss value", value, "1");
    AssertTrue("perk field", ReadRenownPluginEventField("perk=rapid_fire;quality=strange;level=2", "quality", value, sizeof(value)));
    AssertStrEq("quality value", value, "strange");
    AssertFalse("a field the event lacks", ReadRenownPluginEventField("boss=0", "giant", value, sizeof(value)));
    AssertFalse("nothing", ReadRenownPluginEventField("", "boss", value, sizeof(value)));
}

// Splits "a,b,c" of perk ids into catalog indexes. Returns how many.
int ReadRenownTestPerkList(const char[] text, int[] perks, int maxPerks)
{
    if (text[0] == '\0')
    {
        return 0;
    }
    char ids[Perk_Count][32];
    int count = ExplodeString(text, ",", ids, sizeof(ids), sizeof(ids[]));
    int found = 0;
    for (int index = 0; index < count && found < maxPerks; index++)
    {
        int perk = FindRenownPerk(ids[index]);
        char message[96];
        FormatEx(message, sizeof(message), "the plugin knows perk %s", ids[index]);
        AssertTrue(message, perk != -1);
        perks[found++] = perk;
    }
    return found;
}

public void RenownTest_GauntletPerkParity()
{
    RequireRenownTestFixture("gauntlet_perks");
    AssertTrue("gauntlet_perks has entries", g_RenownTestFixtures.GotoFirstSubKey());
    int count = 0;
    do
    {
        char text[256], expected[256], label[96];
        g_RenownTestFixtures.GetString("id", text, sizeof(text));
        FormatEx(label, sizeof(label), "perk %d is %s", count, text);
        AssertTrue(label, count < view_as<int>(Perk_Count));
        AssertStrEq(label, g_RenownPerkIds[count], text);
        g_RenownTestFixtures.GetString("name", text, sizeof(text));
        AssertStrEq("name", g_RenownPerkNames[count], text);
        g_RenownTestFixtures.GetString("quality", text, sizeof(text));
        AssertStrEq("quality", g_RenownPerkQualityIds[g_RenownPerkQuality[count]], text);
        AssertEq("max level", g_RenownPerkMaxLevel[count], g_RenownTestFixtures.GetNum("max", -1));
        g_RenownTestFixtures.GetString("classes", text, sizeof(text));
        AssertStrEq("classes", g_RenownPerkClasses[count], text);
        g_RenownTestFixtures.GetString("icon", text, sizeof(text));
        AssertStrEq("icon", g_RenownPerkIcons[count], text);
        g_RenownTestFixtures.GetString("lines", text, sizeof(text));
        AssertStrEq("lines", g_RenownPerkLines[count], text);
        g_RenownTestFixtures.GetString("numbers", expected, sizeof(expected));
        FormatRenownTestPerkNumbers(view_as<RenownPerk>(count), text, sizeof(text));
        AssertStrEq("numbers", text, expected);
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey());
    AssertEq("every perk checked", count, view_as<int>(Perk_Count));
}

void FormatRenownTestPerkNumbers(RenownPerk perk, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    for (int index = 0; index < g_RenownPerkNumberCount[perk]; index++)
    {
        Format(buffer, maxlen, "%s%s%d", buffer, index > 0 ? "," : "", g_RenownPerkNumbers[perk][index]);
    }
}

public void RenownTest_GauntletRollParity()
{
    RequireRenownTestFixture("gauntlet_rolls");
    AssertTrue("gauntlet_rolls has entries", g_RenownTestFixtures.GotoFirstSubKey());
    int count = 0;
    do
    {
        char runId[96], owned[512], classId[16], exclude[256], expected[128], message[160];
        g_RenownTestFixtures.GetString("run", runId, sizeof(runId));
        g_RenownTestFixtures.GetString("owned", owned, sizeof(owned));
        g_RenownTestFixtures.GetString("class", classId, sizeof(classId));
        g_RenownTestFixtures.GetString("exclude", exclude, sizeof(exclude));
        g_RenownTestFixtures.GetString("offers", expected, sizeof(expected));
        int wave = g_RenownTestFixtures.GetNum("wave");
        int levels[Perk_Count];
        ReadRenownTestBuild(owned, levels);
        bool excluded[Perk_Count];
        int excludedPerks[Perk_Count];
        int excludedCount = ReadRenownTestPerkList(exclude, excludedPerks, view_as<int>(Perk_Count));
        for (int index = 0; index < excludedCount; index++)
        {
            excluded[excludedPerks[index]] = true;
        }
        int offers[RENOWN_GAUNTLET_OFFERS];
        int offered = RenownGauntletRollOffer(runId, wave, g_RenownTestFixtures.GetNum("account"), levels, classId, g_RenownTestFixtures.GetNum("boss") == 1, excluded, offers);
        char actual[128];
        actual[0] = '\0';
        for (int slot = 0; slot < offered; slot++)
        {
            Format(actual, sizeof(actual), "%s%s%s", actual, slot > 0 ? "," : "", g_RenownPerkIds[offers[slot]]);
        }
        FormatEx(message, sizeof(message), "roll %d (%s wave %d)", count, runId, wave);
        AssertStrEq(message, actual, expected);
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey());
    AssertEq("200 rolls checked", count, 200);
}

// "id:level,id:level" into levels by catalog index.
void ReadRenownTestBuild(const char[] text, int levels[Perk_Count])
{
    if (text[0] == '\0')
    {
        return;
    }
    char pairs[Perk_Count][48];
    int count = ExplodeString(text, ",", pairs, sizeof(pairs), sizeof(pairs[]));
    for (int index = 0; index < count; index++)
    {
        int colon = FindCharInString(pairs[index], ':');
        AssertTrue("a build entry is id:level", colon > 0);
        pairs[index][colon] = '\0';
        int perk = FindRenownPerk(pairs[index]);
        AssertTrue("a build names a known perk", perk != -1);
        levels[perk] = StringToInt(pairs[index][colon + 1]);
    }
}

public void RenownTest_GauntletRuleParity()
{
    RequireRenownTestFixture("gauntlet_rules");
    char value[32];
    g_CvarGauntletSpareParts.GetDefault(value, sizeof(value));
    AssertEq("spare parts default", StringToInt(value), g_RenownTestFixtures.GetNum("spare_parts", -1));
    g_CvarGauntletPickSeconds.GetDefault(value, sizeof(value));
    int pickSeconds = StringToInt(value);
    AssertEq("pick seconds default", pickSeconds, g_RenownTestFixtures.GetNum("pick_seconds", -1));
    AssertEq("the pick page closes before the game's time", RenownGauntletPageSeconds(pickSeconds), pickSeconds - RENOWN_GAUNTLET_PAGE_LEAD);
    AssertEq("a page is open at least what the API takes", RenownGauntletPageSeconds(6), RENOWN_GAUNTLET_PAGE_MIN);
    AssertFalse("the page has a moment to come", IsRenownGauntletPostLate(100.0, 100.0 + RENOWN_GAUNTLET_POST_WAIT - 1.0));
    AssertTrue("then the menu comes instead", IsRenownGauntletPostLate(100.0, 100.0 + RENOWN_GAUNTLET_POST_WAIT));
    AssertTrue("with most of the time to pick left", RoundToCeil(RENOWN_GAUNTLET_POST_WAIT) * 2 < pickSeconds);
    g_CvarGauntletBossEvery.GetDefault(value, sizeof(value));
    int bossEvery = StringToInt(value);
    AssertEq("boss every default", bossEvery, g_RenownTestFixtures.GetNum("boss_every", -1));
    g_CvarGauntletWaveXp.GetDefault(value, sizeof(value));
    int waveXp = StringToInt(value);
    AssertEq("wave XP default", waveXp, g_RenownTestFixtures.GetNum("wave_xp", -1));
    g_CvarGauntletBossXp.GetDefault(value, sizeof(value));
    int bossXp = StringToInt(value);
    AssertEq("boss XP default", bossXp, g_RenownTestFixtures.GetNum("boss_xp", -1));
    AssertTrue("depths", g_RenownTestFixtures.JumpToKey("depths"));
    AssertTrue("depths has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    int count = 0;
    do
    {
        char key[16], text[32], parts[2][16], message[64];
        g_RenownTestFixtures.GetSectionName(key, sizeof(key));
        g_RenownTestFixtures.GetString(NULL_STRING, text, sizeof(text));
        ExplodeString(text, ",", parts, sizeof(parts), sizeof(parts[]));
        int waves = StringToInt(key);
        // A merc there from wave 1 cleared every boss wave of the run.
        int bossWaves = 0;
        for (int wave = 1; wave <= waves; wave++)
        {
            bossWaves += RenownGauntletIsBossWave(wave, bossEvery) ? 1 : 0;
        }
        FormatEx(message, sizeof(message), "stars at depth %d", waves);
        AssertEq(message, RenownGauntletStars(waves), StringToInt(parts[0]));
        FormatEx(message, sizeof(message), "XP at depth %d", waves);
        AssertEq(message, RenownGauntletRunXp(waves, bossWaves, waveXp, bossXp), StringToInt(parts[1]));
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertTrue("at least 40 depths checked", count >= 40);
}

public void RenownTest_PlaylistStatParity()
{
    RequireRenownTestFixture("playlists");
    AssertTrue("playlists has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    int count = 0;
    do
    {
        char id[32], message[64];
        g_RenownTestFixtures.GetString(NULL_STRING, id, sizeof(id));
        FormatEx(message, sizeof(message), "playlist %d is %s", count, id);
        AssertTrue(message, count < RENOWN_PLAYLIST_COUNT);
        AssertStrEq(message, g_RenownPlaylistIds[count], id);
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertEq("every playlist", count, RENOWN_PLAYLIST_COUNT);

    RequireRenownTestFixture("stats");
    AssertTrue("stats has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    count = 0;
    do
    {
        char key[48], message[96];
        g_RenownTestFixtures.GetString(NULL_STRING, key, sizeof(key));
        bool known = false;
        for (RenownStat stat = Stat_Kills; stat < Stat_Count && !known; stat++)
        {
            known = StrEqual(g_StatJsonNames[stat], key);
        }
        FormatEx(message, sizeof(message), "the plugin syncs stat %s", key);
        AssertTrue(message, known);
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertEq("as many stats as game-data", count, view_as<int>(Stat_Count));
}

#include "renown/gauntlet_return_tests.inc"
#include "renown/gauntlet_late_tests.inc"
#include "renown/gauntlet_wave_end_tests.inc"
#include "renown/gauntlet_mission_tests.inc"
#include "renown/player_mission_tests.inc"
#include "renown/lost_wave_tests.inc"
