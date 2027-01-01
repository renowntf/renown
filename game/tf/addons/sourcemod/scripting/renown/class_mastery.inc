#if defined _RENOWN_CLASS_MASTERY_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_MASTERY_INCLUDED

// ---- Class mastery ----------------------------------------------------------
//
// Five ranks per class, each one a contract done as that class
// (packages/game-data/src/class-mastery.ts). The contracts count here like
// any other, with the "player_class" filter checked per merc, but in order:
// a rank counts only once every rank below it is done here or held, and one
// stat check (one game tick's events) finishes at most one rank of a class.
// The API judges the ranks from the synced progress, one per class per sync,
// and says once, in a sync answer, which rank a merc reached; this file then
// pays its XP and announces it. Rank V's title and nameplate are the final
// reward.
// sm_mastery is registered in InitRenownAchievements.
// The charged robot tiers are three more tracks (class_mastery_charge.inc):
// "class index" below is a track, 1 to 9 for the classes, then the tiers.

#define RENOWN_MASTERY_XP_CAP 5000
#define RENOWN_MASTERY_NEWS_MAX 8
#define RENOWN_MASTERY_RANKS 5
#define RENOWN_MASTERY_ID_PREFIX_LENGTH 14
// The mastery panel line that opens the mastery board in the MOTD.
#define RENOWN_MASTERY_PANEL_KEY_SITE 1
// The one that opens the charged robot tiers.
#define RENOWN_MASTERY_PANEL_KEY_CHARGE 2
// No track, the nine classes and the three charged tiers.
#define RENOWN_MASTERY_TRACKS 13

char g_RenownMasteryClassNames[][] = { "", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer" };
char g_RenownMasteryNumerals[][] = { "", "I", "II", "III", "IV", "V" };

// Ranks the API says the merc holds, per class index: bit 0 is Rank I.
int g_RenownMasteryHeld[MAXPLAYERS + 1][RENOWN_MASTERY_TRACKS];
// The stat check a rank of each class was last finished on, or -1.
int g_RenownMasteryDoneCheck[MAXPLAYERS + 1][RENOWN_MASTERY_TRACKS];
// Moves the stat check id; only the self-tests set it.
int g_RenownMasteryCheckBias;

#include "renown/class_mastery_charge.inc"

bool IsRenownMasteryContract(int contract)
{
    return contract >= 0 && contract < g_ContractCount && StrContains(g_ContractIds[contract], "class-mastery-") == 0;
}

// One stat check: every event of one game tick.
int GetRenownMasteryCheck()
{
    return GetGameTickCount() + g_RenownMasteryCheckBias;
}

void ResetRenownMasteryState(int client)
{
    for (int classIndex = 0; classIndex < RENOWN_MASTERY_TRACKS; classIndex++)
    {
        g_RenownMasteryHeld[client][classIndex] = 0;
        g_RenownMasteryDoneCheck[client][classIndex] = -1;
    }
}

// The class index (1 to 9) of a class id, "pyro", the track of a charged
// tier id, "chaos", or 0.
int FindRenownMasteryClass(const char[] classId)
{
    for (int classIndex = 1; classIndex < sizeof(g_RenownClassIds); classIndex++)
    {
        if (StrEqual(classId, g_RenownClassIds[classIndex]))
        {
            return classIndex;
        }
    }
    return FindRenownChargeTrack(classId);
}

// The class and rank of a mastery contract, "class-mastery-pyro-3".
bool GetRenownMasteryRank(int contract, int &classIndex, int &rank)
{
    if (!IsRenownMasteryContract(contract))
    {
        return false;
    }
    char id[RENOWN_CONTRACT_ID_LENGTH];
    strcopy(id, sizeof(id), g_ContractIds[contract]);
    int dash = FindCharInString(id, '-', true);
    if (dash <= RENOWN_MASTERY_ID_PREFIX_LENGTH)
    {
        return false;
    }
    rank = StringToInt(id[dash + 1]);
    id[dash] = '\0';
    classIndex = FindRenownMasteryClass(id[RENOWN_MASTERY_ID_PREFIX_LENGTH]);
    return classIndex != 0 && rank >= 1 && rank <= RENOWN_MASTERY_RANKS;
}

bool IsRenownMasteryRankHeld(int client, int classIndex, int rank)
{
    return (g_RenownMasteryHeld[client][classIndex] & (1 << (rank - 1))) != 0;
}

// Whether a rank is behind the merc: held, or its contract done here.
bool IsRenownMasteryRankBehind(int client, int classIndex, int rank)
{
    if (IsRenownMasteryRankHeld(client, classIndex, rank))
    {
        return true;
    }
    char trackId[16], id[RENOWN_CONTRACT_ID_LENGTH];
    GetRenownMasteryTrackId(classIndex, trackId, sizeof(trackId));
    FormatEx(id, sizeof(id), "class-mastery-%s-%d", trackId, rank);
    int contract = FindContractIndex(id);
    if (contract < 0)
    {
        return false;
    }
    EnsureContractPeriod(client, contract);
    return g_ContractCompleted[client][contract];
}

// Whether a contract may count now. Any contract but a mastery rank does. A
// rank counts when it is not held, every rank below it is behind the merc,
// and no rank of its class was finished on this stat check.
bool RenownMasteryRankCounts(int client, int contract)
{
    int classIndex, rank;
    if (!GetRenownMasteryRank(contract, classIndex, rank))
    {
        return true;
    }
    if (IsRenownMasteryRankHeld(client, classIndex, rank) || g_RenownMasteryDoneCheck[client][classIndex] == GetRenownMasteryCheck())
    {
        return false;
    }
    for (int lower = 1; lower < rank; lower++)
    {
        if (!IsRenownMasteryRankBehind(client, classIndex, lower))
        {
            return false;
        }
    }
    return true;
}

// The lowest rank of a class not behind the merc, or 0 when all five are.
int GetRenownMasteryOpenRank(int client, int classIndex)
{
    for (int rank = 1; rank <= RENOWN_MASTERY_RANKS; rank++)
    {
        if (!IsRenownMasteryRankBehind(client, classIndex, rank))
        {
            return rank;
        }
    }
    return 0;
}

// A mastery contract was just finished: no other rank of its class counts
// until the next stat check.
void NoteRenownMasteryRankDone(int client, int contract)
{
    int classIndex, rank;
    if (GetRenownMasteryRank(contract, classIndex, rank))
    {
        g_RenownMasteryDoneCheck[client][classIndex] = GetRenownMasteryCheck();
    }
}

// The class the merc plays, 1 to 9, or 0 before they pick one.
int GetRenownMasteryClass(int client)
{
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    return classIndex >= 1 && classIndex <= 9 ? classIndex : 0;
}

// The mastery contracts of one class, Rank I first, and how many are done:
// here, or held from before.
int GetRenownMasteryContracts(int client, int classIndex, int[] contracts, int maxContracts, int &done)
{
    done = 0;
    char prefix[48];
    FormatEx(prefix, sizeof(prefix), "class-mastery-%s-", g_RenownClassIds[classIndex]);
    int count = 0;
    for (int contract = 0; contract < g_ContractCount && count < maxContracts; contract++)
    {
        if (StrContains(g_ContractIds[contract], prefix) != 0)
        {
            continue;
        }
        EnsureContractPeriod(client, contract);
        if (g_ContractCompleted[client][contract] || IsRenownMasteryRankHeld(client, classIndex, count + 1))
        {
            done++;
        }
        contracts[count++] = contract;
    }
    return count;
}

// The one Contracts menu line for class mastery: the class in play.
void AddRenownMasteryMenuItem(int client, Menu menu)
{
    int classIndex = GetRenownMasteryClass(client);
    if (classIndex == 0)
    {
        return;
    }
    int contracts[8];
    int done;
    int count = GetRenownMasteryContracts(client, classIndex, contracts, sizeof(contracts), done);
    if (count == 0)
    {
        return;
    }
    char line[96];
    FormatEx(line, sizeof(line), "Class mastery: %s, %d of %d ranks", g_RenownMasteryClassNames[classIndex], done, count);
    menu.AddItem("mastery", line);
}

// !mastery and Contracts > Class mastery: the five ranks of the class the
// merc is playing, in the same panel as every other contract.
void ShowRenownMasteryPanel(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int classIndex = GetRenownMasteryClass(client);
    if (classIndex == 0)
    {
        RenownChat(client, "Pick a class to see its mastery ranks");
        return;
    }
    int contracts[8];
    int done;
    int count = GetRenownMasteryContracts(client, classIndex, contracts, sizeof(contracts), done);
    if (count == 0)
    {
        RenownChat(client, "{error}Class mastery is not loaded here yet");
        return;
    }
    Panel panel = new Panel();
    SetRenownPanelHead(panel, "Class mastery", "%s, %d of %d ranks", g_RenownMasteryClassNames[classIndex], done, count);
    int open = GetRenownMasteryOpenRank(client, classIndex);
    for (int index = 0; index < count; index++)
    {
        int contract = contracts[index];
        int rank = index + 1;
        bool behind = g_ContractCompleted[client][contract] || IsRenownMasteryRankHeld(client, classIndex, rank);
        if (!behind && open != 0 && rank > open)
        {
            DrawRenownPanelLine(panel, "Locked: %s", g_ContractDisplayNames[contract]);
            continue;
        }
        DrawRenownProgressLine(panel, g_ContractDisplayNames[contract], behind, g_ContractProgress[client][contract], g_ContractTarget[contract]);
    }
    panel.DrawText(" ");
    panel.DrawText("Ranks go in order, I to V");
    DrawRenownPanelLine(panel, "Final reward: %s Master title and nameplate", g_RenownMasteryClassNames[classIndex]);
    panel.DrawText("All nine Masters: Grand Mercenary title and nameplate");
#if defined _ripext_included_
    panel.DrawText(" ");
    panel.CurrentKey = RENOWN_MASTERY_PANEL_KEY_SITE;
    panel.DrawItem("See every class and reward");
#endif
    panel.CurrentKey = RENOWN_MASTERY_PANEL_KEY_CHARGE;
    panel.DrawItem("Charged robots");
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownMasteryPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

// Back goes to Contracts, as on every contract panel. The site line opens the
// mastery board (the final rewards of all nine classes) in the MOTD.
public int RenownMasteryPanelHandler(Menu menu, MenuAction action, int client, int key)
{
#if defined _ripext_included_
    if (action == MenuAction_Select && key == RENOWN_MASTERY_PANEL_KEY_SITE && IsRenownPlayer(client))
    {
        RequestRenownMotdTicket(client, "/api/renown/motd-ticket", "mastery", "");
        return 0;
    }
#endif
    if (action == MenuAction_Select && key == RENOWN_MASTERY_PANEL_KEY_CHARGE && IsRenownPlayer(client))
    {
        ShowRenownChargeMasteryPanel(client);
        return 0;
    }
    return RenownContractPanelHandler(menu, action, client, key);
}

public Action CommandRenownMastery(int client, int args)
{
    return CommandRenownScreen(client, args);
}

// Sets the ranks a merc holds from "pyro:3" keys ("grand:1" is skipped).
// Returns whether the key was a class or charged tier rank.
bool SetRenownMasteryHeldKey(int client, const char[] key)
{
    char parts[2][16];
    if (ExplodeString(key, ":", parts, sizeof(parts), sizeof(parts[])) != 2)
    {
        return false;
    }
    int classIndex = FindRenownMasteryClass(parts[0]);
    int rank = StringToInt(parts[1]);
    if (classIndex == 0 || rank < 1 || rank > RENOWN_MASTERY_RANKS)
    {
        return false;
    }
    g_RenownMasteryHeld[client][classIndex] |= 1 << (rank - 1);
    return true;
}

#if defined _ripext_included_
// Reads "masteryHeld" of a sync answer, every rank the merc holds, in place
// of what this server knew. An older API leaves it out: nothing changes.
void ReadRenownMasteryHeld(int client, HTTPResponse response)
{
    JSONArray held = GetRenownAnswerList(response, "masteryHeld");
    if (held == null)
    {
        return;
    }
    for (int classIndex = 0; classIndex < RENOWN_MASTERY_TRACKS; classIndex++)
    {
        g_RenownMasteryHeld[client][classIndex] = 0;
    }
    char key[32];
    for (int index = 0; index < held.Length; index++)
    {
        if (held.GetString(index, key, sizeof(key)))
        {
            SetRenownMasteryHeldKey(client, key);
        }
    }
    delete held;
}
#endif

// Rank V and Grand Mercenary are the final rewards: a title and a nameplate
// (a charged tier has the title only) to wear, and news for the whole server.
// Ranks I to IV pay XP only.
bool IsRenownMasteryFinal(const char[] title, int level, bool grand)
{
    return title[0] != '\0' && (level >= RENOWN_MASTERY_RANKS || grand);
}

// What the merc reads for one rank reached: the rank and its XP, then the
// final reward, or the rank that opens next. A charged tier has no nameplate.
void SayRenownMasteryRank(int client, const char[] name, const char[] title, int level, bool grand, int xp, bool worn, bool charged = false)
{
    if (xp > 0)
    {
        RenownChat(client, "%s mastery: {title}%s{reset}, {xp}+%d XP{reset}", charged ? "Charged robot" : "Class", name, xp);
    }
    else
    {
        RenownChat(client, "%s mastery: {title}%s{reset}", charged ? "Charged robot" : "Class", name);
    }
    if (IsRenownMasteryFinal(title, level, grand))
    {
        RenownChat(client, "Final reward: {title}%s{reset} title%s", title, charged ? "" : " and nameplate");
        if (worn)
        {
            RenownChat(client, "Title worn in chat. Swap it in the Loadout on renown.tf");
        }
        else
        {
            RenownChat(client, "Wear %s from the Loadout on renown.tf", charged ? "it" : "them");
        }
    }
    else if (level >= 1 && level < RENOWN_MASTERY_RANKS && !grand)
    {
        RenownChat(client, "Next: Rank %s. Open it with !mastery", g_RenownMasteryNumerals[level + 1]);
    }
}

#if defined _ripext_included_
// Reads the "mastery" list of a sync answer: the class mastery ranks this
// merc reached since the last sync, Rank I first, at most one per class.
void AnnounceRenownMastery(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    ReadRenownMasteryHeld(client, response);
    // The Master title the API just put on, or nothing.
    char worn[64];
    if (response.Data == null || !ReadRenownJsonString(view_as<JSONObject>(response.Data), "masteryWorn", worn, sizeof(worn)))
    {
        worn[0] = '\0';
    }
    JSONArray ranks = GetRenownAnswerList(response, "mastery");
    if (ranks == null)
    {
        return;
    }
    int total = ranks.Length;
    int told = 0;
    for (int index = 0; index < total && told < RENOWN_MASTERY_NEWS_MAX; index++)
    {
        JSONObject rank = view_as<JSONObject>(ranks.Get(index));
        if (rank == null)
        {
            continue;
        }
        char name[64], title[64], classId[16];
        bool named = GetRenownJsonString(rank, "name", name, sizeof(name));
        GetRenownJsonString(rank, "title", title, sizeof(title));
        GetRenownJsonString(rank, "classId", classId, sizeof(classId));
        int level = GetRenownJsonInt(rank, "rank");
        int xp = GetRenownJsonInt(rank, "xp");
        delete rank;
        if (!named)
        {
            continue;
        }
        CleanRenownChatText(name, sizeof(name));
        CleanRenownChatText(title, sizeof(title));
        if (xp > RENOWN_MASTERY_XP_CAP)
        {
            xp = RENOWN_MASTERY_XP_CAP;
        }
        if (xp > 0)
        {
            GrantRenownXp(client, xp);
        }
        RenownTrace("mastery", "client=%d class=%s rank=%d title=%s xp=%d", client, classId, level, title, xp);
        bool grand = StrEqual(classId, "grand");
        bool charged = FindRenownChargeTrack(classId) != 0;
        SayRenownMasteryRank(client, name, title, level, grand, xp, worn[0] != '\0', charged);
        LogRenownChargeMasteryRank(classId, level, xp);
        char key[32];
        FormatEx(key, sizeof(key), "%s:%d", classId, level);
        SetRenownMasteryHeldKey(client, key);
        if (IsRenownMasteryFinal(title, level, grand))
        {
            // "an Engineer Master", "an Overcharged Master", "a Pyro Master".
            if (title[0] == 'E' || title[0] == 'O' || title[0] == 'A')
            {
                RenownChatAll("{value}%N{reset} is now an {title}%s{reset}", client, title);
            }
            else
            {
                RenownChatAll("{value}%N{reset} is now a {title}%s{reset}", client, title);
            }
        }
        told++;
    }
    delete ranks;
    if (told > 0)
    {
        PlayRenownContractCompleteSound(client);
        SavePlayerState(client);
    }
}
#endif
