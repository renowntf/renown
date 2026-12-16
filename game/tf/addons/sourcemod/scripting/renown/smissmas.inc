#if defined _RENOWN_SMISSMAS_INCLUDED
    #endinput
#endif
#define _RENOWN_SMISSMAS_INCLUDED

#include <stocksoup/tf/econ>

// Smissmas in the server (game-data smissmas.ts). While the season wears the
// "winter" theme:
// - BLU robots, giants too, wear TF2's B.M.O.C. (item 666), the Santa hat the
//   site's robots wear. Not the Sentry Buster (its model has no class head
//   for a class hat), and never the Tank, which is not a player.
// - Their weapons that have a Festive copy are drawn as it: the weapon's item
//   definition index is set to the Festive one, so clients draw the lights.
//   Same weapon entity, same item class, same stats; the attributes the popfile
//   gave it stay on the weapon (g_RenownFestivePairs says what stays stock).
// - A merc who finishes a Smissmas contract gets a holiday line in chat.
// Looks only: nothing here changes a robot's health, damage or behaviour.
//
// The theme: renown_smissmas "on" or "off" forces it. "auto" (the default)
// takes the "theme" of the API's server config, and before the API answers,
// or with no API, the date: December and 1 to 7 January (UTC), the rule of
// announcements.inc.
//
// Not done here: a merc's own Santa Hat 2026 from the Locker. The plugin
// reads only a merc's title and name paint from the API (cosmetics.inc), so
// there is no path yet that tells the game server a merc wears the hat.

#define RENOWN_SMISSMAS_HAT_DEFINDEX 666
#define RENOWN_SMISSMAS_HAT_MODEL "models/player/items/all_class/xms_santa_hat_%s.mdl"
// The population spawner gives a robot its popfile items and attributes in
// the tick it spawns; this runs after.
#define RENOWN_SMISSMAS_DRESS_DELAY 0.1
#define RENOWN_SMISSMAS_THEME_LENGTH 16

ConVar g_CvarRenownSmissmas;
// "theme" of the last server config ("winter" is Smissmas); empty until the
// API answers.
char g_RenownSmissmasApiTheme[RENOWN_SMISSMAS_THEME_LENGTH];
Handle g_RenownEquipWearableCall;
int g_RenownSmissmasHat[MAXPLAYERS + 1] = {INVALID_ENT_REFERENCE, ...};

#include "renown/smissmas_festive.inc"
#include "renown/seasonal_models.inc"

// TFClassType -> the class part of TF2's per-class hat models.
char g_RenownSmissmasHatClasses[10][] =
{
    "",
    "scout",
    "sniper",
    "soldier",
    "demo",
    "medic",
    "heavy",
    "pyro",
    "spy",
    "engineer",
};

// What each Smissmas contract pays besides its medal and stamp, and the
// medal (game-data smissmas.ts, SMISSMAS_REWARDS). Empty: the medal only.
char g_RenownSmissmasContractIds[][] =
{
    "smissmas-naughty-list",
    "smissmas-nice-list",
    "smissmas-gift-wrapped",
    "smissmas-fireside",
    "smissmas-stocking-stuffers",
    "smissmas-sleigh-wreck",
    "smissmas-silent-night",
    "smissmas-return-to-sender",
    "smissmas-twelve-waves",
    "smissmas-home-for-smissmas",
};
char g_RenownSmissmasContractItems[][] =
{
    "the Naughty List title",
    "the Nice List title",
    "the Smissmas Spirit name paint",
    "",
    "the Santa Hat 2026",
    "",
    "",
    "",
    "the Snowed-in Foundry banner",
    "the String Lights frame",
};
char g_RenownSmissmasContractMedals[][] =
{
    "Naughty list",
    "Nice list",
    "Gift wrapper",
    "Fireside medic",
    "Stocking stuffer",
    "Sleigh wrecker",
    "Silent night",
    "Return to sender",
    "Twelve waves",
    "Home for Smissmas",
};

void InitRenownSmissmas()
{
    g_CvarRenownSmissmas = CreateConVar("renown_smissmas", "auto", "Smissmas in the server: robots wear the B.M.O.C. and Festive weapons (auto: the API's season theme, else December to 7 January UTC; on; off)");
    HookEventEx("post_inventory_application", Event_RenownSmissmasSpawn, EventHookMode_Post);
    InitRenownHolidayLooks();
    // CTFPlayer::EquipWearable sits just before RemoveWearable in the vtable,
    // and SourceMod's own TF2 gamedata knows RemoveWearable.
    GameData conf = new GameData("sm-tf2.games");
    if (conf != null)
    {
        int offset = conf.GetOffset("RemoveWearable");
        delete conf;
        if (offset > 0)
        {
            StartPrepSDKCall(SDKCall_Player);
            PrepSDKCall_SetVirtual(offset - 1);
            PrepSDKCall_AddParameter(SDKType_CBaseEntity, SDKPass_Pointer);
            g_RenownEquipWearableCall = EndPrepSDKCall();
        }
    }
    if (g_RenownEquipWearableCall == null)
    {
        LogError("Renown: no EquipWearable call, robots go without the Smissmas hat");
    }
}

void RenownSmissmasMapStart()
{
    g_RenownFestivePopfile[0] = '\0';
    g_RenownFestivePopfileSafe = false;
    char model[PLATFORM_MAX_PATH];
    for (int classIndex = 1; classIndex < sizeof(g_RenownSmissmasHatClasses); classIndex++)
    {
        FormatEx(model, sizeof(model), RENOWN_SMISSMAS_HAT_MODEL, g_RenownSmissmasHatClasses[classIndex]);
        PrecacheModel(model, true);
    }
    for (int index = 0; index < sizeof(g_RenownFestiveModels); index++)
    {
        PrecacheModel(g_RenownFestiveModels[index], true);
    }
    PrecacheRenownHolidayLooks();
}

#if defined _ripext_included_
// The "theme" of the server config: the season's holiday dress.
void ApplyRenownSmissmasConfig(JSONObject root)
{
    if (!HasRenownJsonValue(root, "theme"))
    {
        return;
    }
    char theme[RENOWN_SMISSMAS_THEME_LENGTH];
    if (root.GetString("theme", theme, sizeof(theme)))
    {
        strcopy(g_RenownSmissmasApiTheme, sizeof(g_RenownSmissmasApiTheme), theme);
        // The bomb follows the season (seasonal_models.inc).
        ApplyRenownHolidayBombs();
    }
}
#endif

// The theme decision. mode is renown_smissmas; apiTheme the API's theme, or
// empty when it has not answered; month and day are today's, UTC.
bool RenownSmissmasDecision(const char[] mode, const char[] apiTheme, int month, int day)
{
    if (StrEqual(mode, "off", false))
    {
        return false;
    }
    if (StrEqual(mode, "on", false))
    {
        return true;
    }
    if (apiTheme[0] != '\0')
    {
        return StrEqual(apiTheme, "winter", false);
    }
    return month == 12 || (month == 1 && day <= 7);
}

bool IsRenownSmissmasOn()
{
    char mode[8] = "auto";
    if (g_CvarRenownSmissmas != null)
    {
        g_CvarRenownSmissmas.GetString(mode, sizeof(mode));
    }
    int month, day;
    RenownUtcMonthDay(GetTime(), month, day);
    return RenownSmissmasDecision(mode, g_RenownSmissmasApiTheme, month, day);
}

// Who gets dressed: a BLU bot while it is Smissmas, giants too, never the
// Sentry Buster. The Tank is not a player and never comes here.
bool IsRenownSmissmasRobot(bool smissmas, bool fakeClient, int team, bool sentryBuster)
{
    return smissmas && fakeClient && team == view_as<int>(TFTeam_Blue) && !sentryBuster;
}

bool IsRenownSentryBusterModel(int client)
{
    char model[PLATFORM_MAX_PATH];
    GetClientModel(client, model, sizeof(model));
    return StrContains(model, "sentry_buster", false) != -1;
}

public void Event_RenownSmissmasSpawn(Event event, const char[] name, bool dontBroadcast)
{
    int userId = event.GetInt("userid");
    int client = GetClientOfUserId(userId);
    if (client <= 0 || !IsFakeClient(client) || !IsRenownMvmRuntime())
    {
        return;
    }
    CreateTimer(RENOWN_SMISSMAS_DRESS_DELAY, Timer_RenownSmissmasDress, userId, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownSmissmasDress(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client <= 0 || !IsClientInGame(client))
    {
        return Plugin_Stop;
    }
    // A robot's last life may have left a hat; a Sentry Buster gets none.
    RemoveRenownSmissmasHat(client);
    if (!IsPlayerAlive(client) || !IsRenownSmissmasRobot(IsRenownSmissmasOn(), IsFakeClient(client), GetClientTeam(client), IsRenownSentryBusterModel(client)))
    {
        return Plugin_Stop;
    }
    GiveRenownSmissmasHat(client);
    if (IsRenownFestiveMissionSafe())
    {
        DressRenownFestiveWeapons(client);
    }
    return Plugin_Stop;
}

void RemoveRenownSmissmasHat(int client)
{
    int hat = EntRefToEntIndex(g_RenownSmissmasHat[client]);
    g_RenownSmissmasHat[client] = INVALID_ENT_REFERENCE;
    if (hat <= MaxClients || !IsValidEntity(hat))
    {
        return;
    }
    if (GetEntPropEnt(hat, Prop_Send, "m_hOwnerEntity") == client)
    {
        TF2_RemoveWearable(client, hat);
    }
    else
    {
        RemoveEntity(hat);
    }
}

// Puts a spawned wearable on a player. False without the EquipWearable call.
bool EquipRenownWearable(int client, int wearable)
{
    if (g_RenownEquipWearableCall == null)
    {
        return false;
    }
    // A wearable the economy did not hand out is drawn only when validated.
    if (HasEntProp(wearable, Prop_Send, "m_bValidatedAttachedEntity"))
    {
        SetEntProp(wearable, Prop_Send, "m_bValidatedAttachedEntity", 1);
    }
    SDKCall(g_RenownEquipWearableCall, client, wearable);
    return true;
}

// The B.M.O.C. as a wearable, with the model of the robot's class.
void GiveRenownSmissmasHat(int client)
{
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (g_RenownEquipWearableCall == null || classIndex < 1 || classIndex >= sizeof(g_RenownSmissmasHatClasses))
    {
        return;
    }
    int hat = TF2_SpawnWearable(RENOWN_SMISSMAS_HAT_DEFINDEX);
    if (hat <= MaxClients || !IsValidEntity(hat))
    {
        return;
    }
    EquipRenownWearable(client, hat);
    char model[PLATFORM_MAX_PATH];
    FormatEx(model, sizeof(model), RENOWN_SMISSMAS_HAT_MODEL, g_RenownSmissmasHatClasses[classIndex]);
    SetEntProp(hat, Prop_Send, "m_nModelIndex", PrecacheModel(model, true));
    // BLU's skin.
    SetEntProp(hat, Prop_Send, "m_nSkin", 1);
    g_RenownSmissmasHat[client] = EntIndexToEntRef(hat);
}

// ---------------------------------------------------------------- chat

bool IsRenownSmissmasContractId(const char[] id)
{
    return strncmp(id, "smissmas-", 9) == 0;
}

int FindRenownSmissmasContract(const char[] id)
{
    for (int index = 0; index < sizeof(g_RenownSmissmasContractIds); index++)
    {
        if (StrEqual(g_RenownSmissmasContractIds[index], id))
        {
            return index;
        }
    }
    return -1;
}

// A finished Smissmas contract, said the way TF2 says a found item. The API
// pays it with the merc's next sync (smissmas-store.ts).
void AnnounceRenownSmissmasContract(int client, int contract)
{
    int index = FindRenownSmissmasContract(g_ContractIds[contract]);
    if (index == -1)
    {
        RenownChat(client, "Smissmas contract done: {value}%s{reset}", g_ContractDisplayNames[contract]);
        return;
    }
    if (g_RenownSmissmasContractItems[index][0] != '\0')
    {
        RenownChatAll("%N has unwrapped: {value}%s{reset}", client, g_RenownSmissmasContractItems[index]);
    }
    else
    {
        RenownChatAll("%N earned the {title}%s{reset} medal", client, g_RenownSmissmasContractMedals[index]);
    }
    RenownChat(client, "Medal and stamp added to your {cmd}renown.tf{reset} profile");
}

#if defined RENOWN_TESTS
#include "renown/smissmas_tests.inc"
#endif
