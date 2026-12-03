#if defined _RENOWN_SEASON_PASS_INCLUDED
    #endinput
#endif
#define _RENOWN_SEASON_PASS_INCLUDED

// The season pass (rules in game-data season-pass.ts, API in
// season-pass-store.ts): fifty levels a season, a reward on every level,
// claimed on renown.tf. The pass level comes from season XP, which the
// plugin already syncs.
//
// When a sync raises the merc's pass level, the sync answer's "seasonPass"
// object says so ("level": the new level, "waiting": rewards not claimed
// yet), once per level. This only tells the merc in chat; the API pays the
// rewards when they claim them on the site. Nothing here touches combat.

#define RENOWN_SEASON_PASS_LEVELS 50

#if defined _ripext_included_
// Reads the "seasonPass" object of a sync answer.
void AnnounceRenownSeasonPass(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONObject pass = GetRenownAnswerObject(response, "seasonPass");
    if (pass == null)
    {
        return;
    }
    int level = GetRenownJsonInt(pass, "level");
    int waiting = GetRenownJsonInt(pass, "waiting");
    delete pass;
    if (level < 2 || level > RENOWN_SEASON_PASS_LEVELS)
    {
        return;
    }
    if (waiting > 1)
    {
        RenownChat(client, "Season pass level {value}%d{reset}: {value}%d rewards{reset} are waiting for you on {value}renown.tf{reset}.", level, waiting);
    }
    else
    {
        RenownChat(client, "Season pass level {value}%d{reset}: a reward is waiting for you on {value}renown.tf{reset}.", level);
    }
}
#endif
