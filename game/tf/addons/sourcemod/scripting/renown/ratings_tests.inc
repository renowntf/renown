#if defined _RENOWN_RATINGS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RATINGS_TESTS_INCLUDED

// End-of-match rating: unit tests (test build only, run by the end screen
// suite, tests_end_screen.inc). Included from ratings.inc.

#if defined RENOWN_TESTS
#include <testing>

void RunRenownRatingTests()
{
    char savedRunId[64], savedLabel[128], savedNextMap[PLATFORM_MAX_PATH], savedNextTitle[RENOWN_PLAYLIST_TITLE_LENGTH];
    strcopy(savedRunId, sizeof(savedRunId), g_RatingRunId);
    strcopy(savedLabel, sizeof(savedLabel), g_RatingMissionLabel);
    strcopy(savedNextMap, sizeof(savedNextMap), g_Playlist.nextMap);
    strcopy(savedNextTitle, sizeof(savedNextTitle), g_Playlist.nextTitle);
    int savedOpenUntil = g_RatingOpenUntil;

    strcopy(g_RatingRunId, sizeof(g_RatingRunId), "mvm_decoy-1796000000");
    strcopy(g_RatingMissionLabel, sizeof(g_RatingMissionLabel), "Blitz: Decoy");
    strcopy(g_Playlist.nextMap, sizeof(g_Playlist.nextMap), "mvm_rottenburg");
    strcopy(g_Playlist.nextTitle, sizeof(g_Playlist.nextTitle), "Rottenburg");

    // Two questions, and neither names the next map.
    char title[192];
    FormatRenownRatingTitle(title, sizeof(title), false);
    AssertTrue("the first question is the match", StrContains(title, "How was the match?") == 0);
    AssertEq("no next map in it", StrContains(title, "Rottenburg"), -1);
    FormatRenownRatingTitle(title, sizeof(title), true);
    AssertTrue("the second question is the mission", StrContains(title, "How was the mission?") == 0);
    AssertTrue("it says which mission", StrContains(title, "Blitz: Decoy") > 0);
    AssertEq("no next map there either", StrContains(title, "Rottenburg"), -1);

    // Nor does the wave line, until the rating closes.
    g_RatingOpenUntil = GetTime() + 60;
    AssertFalse("no next map while a run can be rated", RenownWaveLineNamesNext());
    g_RatingOpenUntil = GetTime() - 1;
    AssertTrue("the next map is back after that", RenownWaveLineNamesNext());

    // The match answer stands alone; a mission answer outlives a new one.
    int merc = CreateFakeClient("Renown Rating Test");
    AssertTrue("stand-in joined", merc > 0);
    int savedMatch = g_RatingGiven[merc], savedMission = g_RatingMissionGiven[merc], savedUserId = g_RatingUserId[merc];
    g_RatingGiven[merc] = 0;
    g_RatingMissionGiven[merc] = 2;
    g_RatingUserId[merc] = GetClientUserId(merc) + 1;
    AssertFalse("another merc's answers", HasRenownRated(merc));
    SetRenownMatchAnswer(merc, 1);
    AssertTrue("rated with the match alone", HasRenownRated(merc));
    AssertEq("the other merc's mission answer is gone", g_RatingMissionGiven[merc], -1);
    g_RatingMissionGiven[merc] = 2;
    SetRenownMatchAnswer(merc, 0);
    AssertEq("the mission answer stays", g_RatingMissionGiven[merc], 2);
    g_RatingGiven[merc] = savedMatch;
    g_RatingMissionGiven[merc] = savedMission;
    g_RatingUserId[merc] = savedUserId;
    KickClient(merc);

#if defined _ripext_included_
    JSONObject payload = new JSONObject();
    char value[16];
    SetRenownRatingAnswers(payload, 0, -1);
    payload.GetString("rating", value, sizeof(value));
    AssertStrEq("the match answer", value, "very_good");
    AssertTrue("a mission not rated is sent as empty", payload.HasKey("missionRating"));
    payload.GetString("missionRating", value, sizeof(value));
    AssertStrEq("empty", value, "");
    SetRenownRatingAnswers(payload, 0, 2);
    payload.GetString("missionRating", value, sizeof(value));
    AssertStrEq("the mission answer", value, "bad");

    // A rating that met an API restart goes again, but never over a newer one.
    RenownApiOutage savedOutage;
    savedOutage = g_RatingSendOutage;
    g_RatingSendOutage.tries = 1;
    int now = 1800000000;
    payload.SetString("steamId", "rating-test");
    DataPack first = PackRenownRating(payload, now);
    AssertTrue("a rating goes again in 2 s", GetRenownRatingResendDelay(first, now) == 2.0);
    AssertTrue("not once it is too old for the API", GetRenownRatingResendDelay(first, now + 290) < 0.0);
    JSONObject changed = new JSONObject();
    changed.SetString("steamId", "rating-test");
    DataPack second = PackRenownRating(changed, now + 5);
    AssertTrue("nor once the merc changed the answer", GetRenownRatingResendDelay(first, now + 5) < 0.0);
    AssertTrue("the new answer still does", GetRenownRatingResendDelay(second, now + 5) == 2.0);
    DropRenownRating(first);
    DropRenownRating(second);
    g_RatingNewest.Remove("rating-test");
    g_RatingSendOutage = savedOutage;
#endif

    strcopy(g_RatingRunId, sizeof(g_RatingRunId), savedRunId);
    strcopy(g_RatingMissionLabel, sizeof(g_RatingMissionLabel), savedLabel);
    strcopy(g_Playlist.nextMap, sizeof(g_Playlist.nextMap), savedNextMap);
    strcopy(g_Playlist.nextTitle, sizeof(g_Playlist.nextTitle), savedNextTitle);
    g_RatingOpenUntil = savedOpenUntil;
}
#endif
