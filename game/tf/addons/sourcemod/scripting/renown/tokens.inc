#if defined _RENOWN_TOKENS_INCLUDED
    #endinput
#endif
#define _RENOWN_TOKENS_INCLUDED

// Class and weapon tokens: the balance in each cookie, crafting a better
// quality from the one below, and the console commands. The Tokens menu
// (menu_tokens.inc) calls the same rules.

#define RENOWN_TOKEN_KIND_CLASS 0
#define RENOWN_TOKEN_KIND_WEAPON 1

int g_CommandCraftCounts[RENOWN_TOKEN_TIER_COUNT] = { 0, 20, 10, 5 };

enum RenownCraftResult
{
    Craft_Ok,
    Craft_InvalidTier,
    Craft_InvalidIdentity,
    Craft_Insufficient,
};

int FindTokenTier(const char[] value)
{
    for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++) if (StrEqual(value, g_RenownTokenTierKeys[tier], false)) return tier;
    return -1;
}

int FindClassIndex(const char[] value)
{
    for (int index = 0; index < 9; index++) if (StrEqual(value, g_RenownClassKeys[index], false)) return index;
    return -1;
}

int FindSlotIndex(const char[] value)
{
    for (int index = 0; index < 3; index++) if (StrEqual(value, g_RenownSlotNames[index], false)) return index;
    return -1;
}

// "class scout" or "weapon melee" as typed in a command. kind and identity
// are -1 when the kind is neither; identity is -1 when the name is unknown.
void ParseRenownTokenIdentity(const char[] kindName, const char[] identityName, int &kind, int &identity)
{
    kind = -1;
    identity = -1;
    if (StrEqual(kindName, "class", false))
    {
        kind = RENOWN_TOKEN_KIND_CLASS;
        identity = FindClassIndex(identityName);
    }
    else if (StrEqual(kindName, "weapon", false))
    {
        kind = RENOWN_TOKEN_KIND_WEAPON;
        identity = FindSlotIndex(identityName);
    }
}

// "class:freelance:scout" or "weapon:freelance:melee", as the API names a
// token. False for every other tier and for a name that is not known.
bool ParseRenownFreelanceTokenKey(const char[] key, int &kind, int &identity)
{
    kind = -1;
    identity = -1;
    char parts[4][16];
    if (ExplodeString(key, ":", parts, sizeof(parts), sizeof(parts[])) != 3 || !StrEqual(parts[1], g_RenownTokenTierKeys[TokenTier_Freelance]))
    {
        return false;
    }
    ParseRenownTokenIdentity(parts[0], parts[2], kind, identity);
    return kind != -1 && identity != -1;
}

Cookie GetRenownTokenCookie(int kind, int identity, int tier)
{
    if (tier < 0 || tier >= RENOWN_TOKEN_TIER_COUNT)
    {
        return null;
    }
    if (kind == RENOWN_TOKEN_KIND_CLASS && identity >= 0 && identity < 9)
    {
        return g_CookieClassTokens[identity][tier];
    }
    if (kind == RENOWN_TOKEN_KIND_WEAPON && identity >= 0 && identity < 3)
    {
        return g_CookieWeaponTokens[identity][tier];
    }
    return null;
}

int GetRenownTokenCount(int client, int kind, int identity, int tier)
{
    Cookie cookie = GetRenownTokenCookie(kind, identity, tier);
    if (cookie == null || !IsRenownPlayer(client))
    {
        return 0;
    }
    return GetCookieInt(client, cookie);
}

int CountPlayerTokens(int client)
{
    int total = 0;
    for (int classIndex = 0; classIndex < 9; classIndex++) for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++) total = SaturatingAdd(total, GetCookieInt(client, g_CookieClassTokens[classIndex][tier]));
    for (int slot = 0; slot < 3; slot++) for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++) total = SaturatingAdd(total, GetCookieInt(client, g_CookieWeaponTokens[slot][tier]));
    return total;
}

#if defined _ripext_included_
// The "tokens" part of the sync inventory (sync_payload.inc): every token
// the merc holds, as "class:<tier>:<class>" or "weapon:<tier>:<slot>".
void AddRenownTokenInventory(int client, JSONObject inventory)
{
    JSONObject tokens = new JSONObject();
    char tokenKey[48];
    for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++)
    {
        for (int classIndex = 0; classIndex < 9; classIndex++)
        {
            FormatEx(tokenKey, sizeof(tokenKey), "class:%s:%s", g_RenownTokenTierKeys[tier], g_RenownClassKeys[classIndex]);
            SetRenownJsonHeld(tokens, tokenKey, GetCookieInt(client, g_CookieClassTokens[classIndex][tier]));
        }
        for (int slot = 0; slot < 3; slot++)
        {
            FormatEx(tokenKey, sizeof(tokenKey), "weapon:%s:%s", g_RenownTokenTierKeys[tier], g_RenownSlotNames[slot]);
            SetRenownJsonHeld(tokens, tokenKey, GetCookieInt(client, g_CookieWeaponTokens[slot][tier]));
        }
    }
    inventory.Set("tokens", tokens);
    delete tokens;
}

// Reads the "tokenGrants" list of a sync answer: Freelance tokens this merc
// picked in their backpack on the site. The API hands each one out once
// (sync_payout_ids.inc).
void PayRenownTokenGrants(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONArray grants = GetRenownAnswerList(response, "tokenGrants");
    if (grants == null)
    {
        return;
    }
    int tier = view_as<int>(TokenTier_Freelance);
    int total = grants.Length;
    int paid = 0;
    for (int index = 0; index < total && paid < 8; index++)
    {
        JSONObject grant = view_as<JSONObject>(grants.Get(index));
        if (grant == null)
        {
            continue;
        }
        char key[48];
        GetRenownJsonString(grant, "token", key, sizeof(key));
        delete grant;
        int kind, identity;
        if (!ParseRenownFreelanceTokenKey(key, kind, identity))
        {
            continue;
        }
        AddCookieInt(client, GetRenownTokenCookie(kind, identity, tier), 1);
        RenownTrace("reward", "client=%d token_grant=%s", client, key);
        char line[RENOWN_CHAT_LENGTH];
        FormatRenownTokenPickup(kind == RENOWN_TOKEN_KIND_CLASS ? Drop_ClassToken : Drop_WeaponToken, tier, identity, line, sizeof(line), true);
        RenownChat(client, "%s", line);
        paid++;
    }
    delete grants;
    if (paid > 0)
    {
        RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
        SavePlayerState(client);
    }
}
#endif

// The crafting rules live here only. sm_renown_craft and the Tokens menu both
// call this, and it re-reads the balance every time.
RenownCraftResult CraftRenownToken(int client, int kind, int identity, int targetTier)
{
    if (targetTier <= view_as<int>(TokenTier_Freelance) || targetTier >= RENOWN_TOKEN_TIER_COUNT)
    {
        return Craft_InvalidTier;
    }
    int sourceTier = targetTier - 1;
    Cookie sourceCookie = GetRenownTokenCookie(kind, identity, sourceTier);
    Cookie targetCookie = GetRenownTokenCookie(kind, identity, targetTier);
    if (!IsRenownPlayer(client) || sourceCookie == null || targetCookie == null)
    {
        return Craft_InvalidIdentity;
    }
    int required = g_CommandCraftCounts[targetTier];
    if (GetCookieInt(client, sourceCookie) < required)
    {
        return Craft_Insufficient;
    }
    AddCookieInt(client, sourceCookie, -required);
    AddCookieInt(client, targetCookie, 1);
    SavePlayerState(client);
    return Craft_Ok;
}

void GetRenownTokenIdentityName(int kind, int identity, char[] buffer, int maxlen)
{
    if (kind == RENOWN_TOKEN_KIND_CLASS && identity >= 0 && identity < 9)
    {
        FormatEx(buffer, maxlen, "%s class", g_RenownClassNames[identity]);
    }
    else if (kind == RENOWN_TOKEN_KIND_WEAPON && identity >= 0 && identity < 3)
    {
        FormatEx(buffer, maxlen, "%s weapon", g_RenownSlotNames[identity]);
    }
    else
    {
        strcopy(buffer, maxlen, "unknown");
    }
}

void SendRenownCraftResult(int client, bool asReply, RenownCraftResult result, int kind, int identity, int targetTier)
{
    if (result == Craft_InvalidTier)
    {
        RenownSay(client, asReply, "{error}Quality must be mercenary, commando or elite");
        return;
    }
    if (result == Craft_InvalidIdentity)
    {
        RenownSay(client, asReply, "{error}That is not a class or a weapon slot");
        return;
    }
    char identityName[32];
    GetRenownTokenIdentityName(kind, identity, identityName, sizeof(identityName));
    int sourceTier = targetTier - 1;
    if (result == Craft_Insufficient)
    {
        RenownSay(client, asReply, "{error}Need %d %s tokens{reset}, you have %d", g_CommandCraftCounts[targetTier], g_RenownTokenTierNames[sourceTier], GetRenownTokenCount(client, kind, identity, sourceTier));
        return;
    }
    char format[64];
    RenownGradeFormat(g_RenownTokenTierKeys[targetTier], "Crafted {grade}%s %s{reset} token", format, sizeof(format));
    RenownSay(client, asReply, format, g_RenownTokenTierNames[targetTier], identityName);
    RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
}

public Action CommandCraftToken(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!renown_craft")) return Plugin_Handled;
    if (args < 3)
    {
        RenownConsole(client, "Usage: sm_renown_craft <class|weapon> <class or slot> <mercenary|commando|elite>. Or craft in !tokens");
        ShowRenownTokensMenu(client);
        return Plugin_Handled;
    }
    char kindName[16], identityName[24], targetName[24];
    GetCmdArg(1, kindName, sizeof(kindName));
    GetCmdArg(2, identityName, sizeof(identityName));
    GetCmdArg(3, targetName, sizeof(targetName));
    int targetTier = FindTokenTier(targetName);
    int kind, identity;
    ParseRenownTokenIdentity(kindName, identityName, kind, identity);
    RenownCraftResult result = CraftRenownToken(client, kind, identity, targetTier);
    SendRenownCraftResult(client, true, result, kind, identity, targetTier);
    return Plugin_Handled;
}

public Action CommandUpgradeWeapon(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!renown_upgrade")) return Plugin_Handled;
    if (args < 3)
    {
        RenownConsole(client, "Usage: sm_renown_upgrade <class|weapon> <class or slot> <freelance|mercenary|commando|elite>");
        RenownReply(client, "Usage sent to your console");
        return Plugin_Handled;
    }
    char kindName[16], identityName[24], tierName[24];
    GetCmdArg(1, kindName, sizeof(kindName));
    GetCmdArg(2, identityName, sizeof(identityName));
    GetCmdArg(3, tierName, sizeof(tierName));
    int tier = FindTokenTier(tierName);
    if (tier < 0)
    {
        RenownReply(client, "{error}Unknown token quality");
        return Plugin_Handled;
    }
    int kind, identity;
    ParseRenownTokenIdentity(kindName, identityName, kind, identity);
    if (GetRenownTokenCount(client, kind, identity, tier) < 1)
    {
        RenownReply(client, "{error}You have no %s token of that quality", kindName);
        return Plugin_Handled;
    }
    // Slotting is permanent. The token remains owned; the actual MvM station
    // cash upgrade is still performed in-game and is never replaced by this.
    char format[64];
    RenownGradeFormat(g_RenownTokenTierKeys[tier], "Slotted {grade}%s %s{reset} for good", format, sizeof(format));
    RenownReply(client, format, g_RenownTokenTierNames[tier], identityName);
    return Plugin_Handled;
}

#if defined RENOWN_TESTS
#include <testing>

// Part of the "payout ids" suite: a token comes in the same answers.
void CheckRenownFreelanceTokenKeys()
{
    int kind, identity;
    AssertTrue("a class token of the API", ParseRenownFreelanceTokenKey("class:freelance:scout", kind, identity));
    AssertEq("is a class token", kind, RENOWN_TOKEN_KIND_CLASS);
    AssertEq("for Scout", identity, 0);
    AssertTrue("a weapon token of the API", ParseRenownFreelanceTokenKey("weapon:freelance:melee", kind, identity));
    AssertEq("is a weapon token", kind, RENOWN_TOKEN_KIND_WEAPON);
    AssertEq("for Melee", identity, 2);
    AssertFalse("no better tier", ParseRenownFreelanceTokenKey("class:elite:scout", kind, identity));
    AssertFalse("no unknown class", ParseRenownFreelanceTokenKey("class:freelance:civilian", kind, identity));
    AssertFalse("nothing after the name", ParseRenownFreelanceTokenKey("class:freelance:scout:2", kind, identity));
    AssertFalse("no empty key", ParseRenownFreelanceTokenKey("", kind, identity));
}
#endif
