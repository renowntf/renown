#if defined _RENOWN_SYNC_PAYOUTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SYNC_PAYOUTS_INCLUDED

// XP the API pays through a sync answer: contracts it judged done, the
// recruitment drive and the Years of Service badges. The API hands each one
// to one game server once, so a merc on two servers is paid once, and an
// answer that comes twice is paid once (sync_payout_ids.inc). Each amount is
// capped here so a broken answer cannot hand out a fortune.

#if defined _ripext_included_
#define RENOWN_CONTRACT_XP_CAP 5000

// Pays one contract: double while a Birthday Boost or daily duty double XP
// runs (daily_duty.inc).
void PayRenownContract(int client, const char[] kind, const char[] title, int xp, int bars)
{
    if (xp > RENOWN_CONTRACT_XP_CAP)
    {
        xp = RENOWN_CONTRACT_XP_CAP;
    }
    char boost[32];
    int bonus = GetRenownContractBoost(client, xp, boost, sizeof(boost));
    int paid = xp + bonus;
    GrantRenownXp(client, paid);
    RenownTrace("reward", "client=%d contract_xp=%d bars=%d kind=%s title=%s", client, paid, bars, kind, title);
    if (bonus > 0)
    {
        LogMessage("Renown contracts: %s paid %d XP instead of %d%s", title, paid, xp, boost);
    }
    if (!AnnounceRenownRotationPayout(client, kind, title, paid, bars < 0 ? 0 : bars, boost))
    {
        RenownChat(client, "Contract paid: {value}%s{reset}, {xp}+%d XP{reset}%s", title, paid, boost);
    }
}

// Reads the "contractXp" list of a sync answer: contracts this merc finished
// whose XP the API has not paid yet, such as a robot bounty's "+300 XP".
void PayRenownContractXp(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray payouts = GetRenownAnswerList(response, "contractXp");
    if (payouts == null)
    {
        return;
    }
    int total = payouts.Length;
    int paid = 0;
    for (int index = 0; index < total && paid < 8; index++)
    {
        JSONObject payout = view_as<JSONObject>(payouts.Get(index));
        if (payout == null)
        {
            continue;
        }
        char title[96];
        GetRenownJsonString(payout, "title", title, sizeof(title));
        int xp = GetRenownJsonInt(payout, "xp");
        // Daily orders and weekly operations say what they are and the
        // Australium bars they paid (contract_rotation.inc).
        char kind[16];
        GetRenownJsonString(payout, "kind", kind, sizeof(kind));
        int bars = GetRenownJsonInt(payout, "bars");
        delete payout;
        if (xp <= 0)
        {
            continue;
        }
        CleanRenownChatText(title, sizeof(title));
        PayRenownContract(client, kind, title, xp, bars);
        paid++;
    }
    delete payouts;
    if (paid > 0)
    {
        SavePlayerState(client);
    }
}

// Reads the "recruitDrive" object of a sync answer: on opening day, the XP a
// merc banked on the waitlist (check-ins, friends brought in, sign-up orders)
// and the early rewards they earned.
#define RENOWN_RECRUIT_XP_CAP 50000

void PayRenownRecruitDrive(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONObject drive = GetRenownAnswerObject(response, "recruitDrive");
    if (drive == null)
    {
        return;
    }
    int xp = GetRenownJsonInt(drive, "xp");
    char rewards[256];
    rewards[0] = '\0';
    if (drive.HasKey("rewards"))
    {
        JSONArray list = view_as<JSONArray>(drive.Get("rewards"));
        if (list != null)
        {
            JoinRenownJsonStrings(list, 10, 10, 48, ", ", rewards, sizeof(rewards));
            delete list;
        }
    }
    delete drive;
    if (xp > RENOWN_RECRUIT_XP_CAP)
    {
        xp = RENOWN_RECRUIT_XP_CAP;
    }
    if (xp <= 0)
    {
        return;
    }
    GrantRenownXp(client, xp);
    RenownTrace("reward", "client=%d recruit_drive_xp=%d rewards=%s", client, xp, rewards);
    RenownChat(client, "Recruitment drive paid {xp}+%d XP{reset}", xp);
    if (rewards[0] != '\0')
    {
        RenownChat(client, "Early rewards: {item}%s{reset}", rewards);
    }
    PlayRenownContractCompleteSound(client);
    SavePlayerState(client);
}

// Reads the "serviceBadges" list of a sync answer: the Years of Service club
// badges (One-Year Club, Two-Year Club...) this merc earned since the last
// sync. It pays their XP and the whole server hears about the newest.
#define RENOWN_SERVICE_XP_CAP 1000

void PayRenownServiceBadges(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray badges = GetRenownAnswerList(response, "serviceBadges");
    if (badges == null)
    {
        return;
    }
    int total = badges.Length;
    int paid = 0;
    int newestYears = 0;
    char newestName[48];
    newestName[0] = '\0';
    for (int index = 0; index < total && paid < 8; index++)
    {
        JSONObject badge = view_as<JSONObject>(badges.Get(index));
        if (badge == null)
        {
            continue;
        }
        char name[48];
        bool named = GetRenownJsonString(badge, "name", name, sizeof(name));
        int years = GetRenownJsonInt(badge, "years");
        int xp = GetRenownJsonInt(badge, "xp");
        delete badge;
        if (!named || years < 1)
        {
            continue;
        }
        if (xp > RENOWN_SERVICE_XP_CAP)
        {
            xp = RENOWN_SERVICE_XP_CAP;
        }
        CleanRenownChatText(name, sizeof(name));
        if (xp > 0)
        {
            GrantRenownXp(client, xp);
        }
        RenownTrace("reward", "client=%d service_badge=%s years=%d xp=%d", client, name, years, xp);
        RenownChat(client, "Years of Service: {title}%s{reset}, {xp}+%d XP{reset}", name, xp);
        if (years > newestYears)
        {
            newestYears = years;
            strcopy(newestName, sizeof(newestName), name);
        }
        paid++;
    }
    delete badges;
    if (paid > 0)
    {
        RenownChatAll("{value}%N{reset} joined the {title}%s{reset}", client, newestName);
        PlayRenownContractCompleteSound(client);
        SavePlayerState(client);
    }
}
#endif
