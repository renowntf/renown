#if defined _RENOWN_BIRTHDAYS_INCLUDED
    #endinput
#endif
#define _RENOWN_BIRTHDAYS_INCLUDED

// Birthdays: a merc's own day and Team Fortress's (rules in game-data
// birthdays.ts, API in birthday-store.ts).
//
// - The sync answer's "birthday" object carries the merc's birthday boost
//   (double XP from play and contracts for 24 hours after opening their gift
//   crate on the site), XP the API owes them (cake from friends), Team
//   Fortress's party gifts, and whether it is their birthday week.
// - From 23 to 25 August (UTC) the server sets tf_birthday 1: party hats,
//   balloons and confetti. renown_tf_birthday picks the mode: -1 by the date,
//   0 never, 1 now. The API's server config sets it from the Admin page.
//
// Nothing here touches combat.

#define RENOWN_BIRTHDAY_GRANT_XP_CAP 1000
#define RENOWN_BIRTHDAY_GRANTS_MAX 8
#define RENOWN_BIRTHDAY_BOOST_MULTIPLIER 2
// A boost longer than this from now is not believed.
#define RENOWN_BIRTHDAY_BOOST_MAX_SECONDS 90000

ConVar g_CvarRenownTfBirthday;
int g_RenownBirthdayBoostUntil[MAXPLAYERS + 1];
// Keyed by user ID, which survives a map change but not a reconnect, so the
// server hears of a birthday week once per connection. Never cleared.
int g_RenownBirthdayWeekToldUserId[MAXPLAYERS + 1];
bool g_RenownTfBirthdayApplied;
int g_RenownTfBirthdayOriginal;

void InitRenownBirthdays()
{
    g_CvarRenownTfBirthday = CreateConVar("renown_tf_birthday", "-1", "Team Fortress's birthday party (tf_birthday): -1 from 23 to 25 August UTC, 0 never, 1 now", FCVAR_NOTIFY, true, -1.0, true, 1.0);
    g_CvarRenownTfBirthday.AddChangeHook(OnRenownTfBirthdayModeChanged);
    CreateTimer(300.0, Timer_RenownTfBirthday, 0, TIMER_REPEAT);
    ApplyRenownTfBirthday();
}

void ResetRenownBirthdayClient(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownBirthdayBoostUntil[client] = 0;
}

public void OnRenownTfBirthdayModeChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    ApplyRenownTfBirthday();
}

public Action Timer_RenownTfBirthday(Handle timer, any value)
{
    ApplyRenownTfBirthday();
    return Plugin_Continue;
}

// The UTC month and day of a Unix time.
void RenownUtcMonthDay(int unixTime, int &month, int &day)
{
    int z = unixTime / 86400 + 719468;
    int era = z / 146097;
    int doe = z - era * 146097;
    int yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    int doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    int mp = (5 * doy + 2) / 153;
    day = doy - (153 * mp + 2) / 5 + 1;
    month = mp < 10 ? mp + 3 : mp - 9;
}

// The first Team Fortress came out on 24 August 1996. The party runs from the 23rd to
// the 25th, UTC, so it is the 24th everywhere for some of it.
bool IsRenownTfBirthdayParty()
{
    int mode = g_CvarRenownTfBirthday != null ? g_CvarRenownTfBirthday.IntValue : -1;
    if (mode == 0)
    {
        return false;
    }
    if (mode == 1)
    {
        return true;
    }
    int month, day;
    RenownUtcMonthDay(GetTime(), month, day);
    return month == 8 && day >= 23 && day <= 25;
}

void ApplyRenownTfBirthday()
{
    ConVar birthday = FindConVar("tf_birthday");
    if (birthday == null)
    {
        return;
    }
    bool party = IsRenownTfBirthdayParty();
    if (party && !g_RenownTfBirthdayApplied)
    {
        g_RenownTfBirthdayOriginal = birthday.IntValue;
        g_RenownTfBirthdayApplied = true;
        birthday.SetInt(1);
        LogMessage("Renown: Team Fortress's birthday party is on (tf_birthday 1)");
    }
    else if (party && birthday.IntValue != 1)
    {
        // A config ran over it.
        birthday.SetInt(1);
    }
    else if (!party && g_RenownTfBirthdayApplied)
    {
        g_RenownTfBirthdayApplied = false;
        birthday.SetInt(g_RenownTfBirthdayOriginal);
        LogMessage("Renown: Team Fortress's birthday party is over");
    }
}

// Puts tf_birthday back as it was, when the plugin unloads.
void RestoreRenownTfBirthday()
{
    if (!g_RenownTfBirthdayApplied)
    {
        return;
    }
    ConVar birthday = FindConVar("tf_birthday");
    if (birthday != null)
    {
        birthday.SetInt(g_RenownTfBirthdayOriginal);
    }
    g_RenownTfBirthdayApplied = false;
}

// The extra XP the birthday boost adds to `credits`, or 0.
int GetRenownBirthdayBonus(int client, int credits)
{
    if (client < 1 || client > MaxClients || credits <= 0)
    {
        return 0;
    }
    if (GetTime() >= g_RenownBirthdayBoostUntil[client])
    {
        return 0;
    }
    return SaturatingAdd(0, credits * (RENOWN_BIRTHDAY_BOOST_MULTIPLIER - 1));
}

#if defined _ripext_included_
// The "birthdays" part of the server config: the Admin page's party mode.
void ApplyRenownBirthdayConfig(JSONObject root)
{
    if (!HasRenownJsonValue(root, "birthdays") || g_CvarRenownTfBirthday == null)
    {
        return;
    }
    JSONObject birthdays = view_as<JSONObject>(root.Get("birthdays"));
    if (birthdays == null)
    {
        return;
    }
    char mode[8];
    if (birthdays.GetString("tfParty", mode, sizeof(mode)))
    {
        int value = StrEqual(mode, "on") ? 1 : StrEqual(mode, "off") ? 0 : -1;
        if (g_CvarRenownTfBirthday.IntValue != value)
        {
            g_CvarRenownTfBirthday.SetInt(value);
        }
    }
    delete birthdays;
    ApplyRenownTfBirthday();
}

// Reads the "birthday" object of a sync answer. XP that is sent again is
// paid once (sync_payout_ids.inc).
void ApplyRenownBirthdayNews(int client, HTTPResponse response, int caller)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONObject birthday = GetRenownAnswerObject(response, "birthday");
    if (birthday == null)
    {
        return;
    }
    int now = GetTime();
    int boostUntil = GetRenownJsonInt(birthday, "boostUntil");
    if (boostUntil > now + RENOWN_BIRTHDAY_BOOST_MAX_SECONDS)
    {
        boostUntil = now + RENOWN_BIRTHDAY_BOOST_MAX_SECONDS;
    }
    bool boostWasOn = now < g_RenownBirthdayBoostUntil[client];
    g_RenownBirthdayBoostUntil[client] = boostUntil > now ? boostUntil : 0;
    if (!boostWasOn && g_RenownBirthdayBoostUntil[client] > 0)
    {
        int hours = (g_RenownBirthdayBoostUntil[client] - now + 3599) / 3600;
        RenownChat(client, "Birthday Boost: {xp}2x XP{reset} for %d hour%s", hours, hours == 1 ? "" : "s");
    }

    bool week = GetRenownJsonBool(birthday, "week");
    int userId = GetClientUserId(client);
    if (week && g_RenownBirthdayWeekToldUserId[client] != userId)
    {
        g_RenownBirthdayWeekToldUserId[client] = userId;
        RenownChatAll("It's {value}%N{reset}'s birthday week", client);
    }

    int paid = 0;
    JSONArray grants = null;
    if (TakeRenownXpGrants(client, birthday, caller))
    {
        grants = GetRenownJsonList(birthday, "grants");
    }
    if (grants != null)
    {
        for (int index = 0; index < grants.Length && paid < RENOWN_BIRTHDAY_GRANTS_MAX; index++)
        {
            JSONObject grant = view_as<JSONObject>(grants.Get(index));
            if (grant == null)
            {
                continue;
            }
            char label[64];
            GetRenownJsonString(grant, "label", label, sizeof(label));
            int xp = GetRenownJsonInt(grant, "xp");
            delete grant;
            if (xp <= 0)
            {
                continue;
            }
            if (xp > RENOWN_BIRTHDAY_GRANT_XP_CAP)
            {
                xp = RENOWN_BIRTHDAY_GRANT_XP_CAP;
            }
            CleanRenownChatText(label, sizeof(label));
            GrantRenownXp(client, xp);
            RenownChat(client, "%s: {xp}+%d XP{reset}", label, xp);
            paid++;
        }
        delete grants;
    }

    int gifts = 0;
    JSONArray list = GetRenownJsonList(birthday, "partyGifts");
    if (list != null)
    {
        char named[160];
        named[0] = '\0';
        gifts = JoinRenownJsonStrings(list, 4, 4, 48, " and ", named, sizeof(named));
        delete list;
        if (gifts > 0)
        {
            RenownChat(client, "TF2 birthday: you got {item}%s{reset}", named);
        }
    }
    delete birthday;

    if (paid > 0 || gifts > 0)
    {
        PlayRenownContractCompleteSound(client);
    }
    if (paid > 0)
    {
        SavePlayerState(client);
    }
}
#endif
