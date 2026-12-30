#if defined _RENOWN_CONTRACT_ROTATION_NEWS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACT_ROTATION_NEWS_INCLUDED

// Daily orders and weekly operations: reading the board from a sync answer,
// and the chat line for a paid order.
// Included from contract_rotation.inc.

#if defined _ripext_included_
static void ReadRenownRotationPart(int client, JSONObject part, int kind)
{
    int base = GetRenownRotationSlotBase(kind);
    int max = kind == RENOWN_ROTATION_DAILY ? RENOWN_ROTATION_DAILY_MAX : RENOWN_ROTATION_WEEKLY_MAX;
    g_RenownRotationCount[client][kind] = 0;
    g_RenownRotationResetsAt[client][kind] = GetRenownJsonInt(part, "resetsAt");
    JSONArray list = GetRenownJsonList(part, "contracts");
    if (list == null)
    {
        return;
    }
    int count = 0;
    for (int index = 0; index < list.Length && count < max; index++)
    {
        JSONObject entry = view_as<JSONObject>(list.Get(index));
        if (entry == null)
        {
            continue;
        }
        int slot = base + count;
        int goal = GetRenownJsonInt(entry, "goal");
        if (goal <= 0 || !entry.GetString("title", g_RenownRotationTitle[client][slot], RENOWN_ROTATION_TITLE_LENGTH))
        {
            delete entry;
            continue;
        }
        if (!entry.GetString("description", g_RenownRotationText[client][slot], RENOWN_ROTATION_TEXT_LENGTH))
        {
            g_RenownRotationText[client][slot][0] = '\0';
        }
        CleanRenownChatText(g_RenownRotationTitle[client][slot], RENOWN_ROTATION_TITLE_LENGTH);
        CleanRenownChatText(g_RenownRotationText[client][slot], RENOWN_ROTATION_TEXT_LENGTH);
        g_RenownRotationGoal[client][slot] = goal;
        g_RenownRotationProgress[client][slot] = ClampRenownCount(GetRenownJsonInt(entry, "progress"), goal);
        g_RenownRotationXp[client][slot] = ClampRenownCount(GetRenownJsonInt(entry, "xp"), RENOWN_ROTATION_XP_CAP);
        g_RenownRotationBars[client][slot] = ClampRenownCount(GetRenownJsonInt(entry, "bars"), RENOWN_ROTATION_BAR_CAP);
        g_RenownRotationDone[client][slot] = GetRenownJsonBool(entry, "done") || g_RenownRotationProgress[client][slot] >= goal;
        g_RenownRotationTracked[client][slot] = GetRenownJsonBool(entry, "tracked");
        delete entry;
        count++;
    }
    delete list;
    g_RenownRotationCount[client][kind] = count;
}

// Reads the "rotation" object of a sync answer: the merc's daily orders and
// weekly operations as they stand. An API from before the rotation sends
// none, and the menu then leaves the sections out.
void ApplyRenownRotationNews(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONObject rotation = GetRenownAnswerObject(response, "rotation");
    if (rotation == null)
    {
        return;
    }
    JSONObject daily = GetRenownJsonObject(rotation, "daily");
    if (daily != null)
    {
        ReadRenownRotationPart(client, daily, RENOWN_ROTATION_DAILY);
        delete daily;
    }
    JSONObject weekly = GetRenownJsonObject(rotation, "weekly");
    if (weekly != null)
    {
        ReadRenownRotationPart(client, weekly, RENOWN_ROTATION_WEEKLY);
        JSONObject star = GetRenownJsonObject(weekly, "star");
        if (star != null)
        {
            g_RenownRotationStarDone[client] = GetRenownJsonBool(star, "done");
            g_RenownRotationStarXp[client] = ClampRenownCount(GetRenownJsonInt(star, "xp"), RENOWN_ROTATION_XP_CAP);
            g_RenownRotationStarBars[client] = ClampRenownCount(GetRenownJsonInt(star, "bars"), RENOWN_ROTATION_BAR_CAP);
            delete star;
        }
        delete weekly;
    }
    delete rotation;
    g_RenownRotationKnown[client] = true;
}

// The chat line for a rotation payout in "contractXp". False when the
// payout is not a daily order, weekly operation, the weekly star, a
// rotation clear or class clears. `boost` says what doubled the XP, or is
// empty (GetRenownContractBoost).
bool AnnounceRenownRotationPayout(int client, const char[] kind, const char[] title, int xp, int bars, const char[] boost)
{
    char pay[96];
    FormatRenownRotationPay(xp, bars, pay, sizeof(pay));
    StrCat(pay, sizeof(pay), boost);
    if (StrEqual(kind, "daily"))
    {
        RenownChat(client, "Daily order done: {value}%s{reset}, {item}%s{reset}", title, pay);
    }
    else if (StrEqual(kind, "weekly"))
    {
        RenownChat(client, "Operation done: {value}%s{reset}, {item}%s{reset}", title, pay);
    }
    else if (StrEqual(kind, "star"))
    {
        RenownChat(client, "Weekly star earned: {item}%s{reset}", pay);
    }
    else if (StrEqual(kind, "clear"))
    {
        // A mission cleared in its rotation round (rotation-clears.ts): it
        // pays again each time the mission comes back in rotation.
        RenownChat(client, "Rotation clear: {value}%s{reset}, {item}%s{reset}", title, pay);
    }
    else if (StrEqual(kind, "class"))
    {
        // Waves and missions cleared as a class for the first time
        // (class-clears.ts): every class pays them once.
        RenownChat(client, "Class clear: {value}%s{reset}, {item}%s{reset}", title, pay);
    }
    else
    {
        return false;
    }
    PlayRenownContractCompleteSound(client);
    return true;
}
#endif
