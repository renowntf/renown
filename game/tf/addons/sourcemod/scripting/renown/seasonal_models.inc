#if defined _RENOWN_SEASONAL_MODELS_INCLUDED
    #endinput
#endif
#define _RENOWN_SEASONAL_MODELS_INCLUDED

// The bomb and the cash in holiday dress, as titan's MvM servers have them
// (titan-mvm wave.sp and entities.sp):
// - Smissmas: the bomb is a festive gift, cash one of the four birthday gibs.
// - Halloween: a jack-o'-lantern bomb, Halloween gift cash.
// - April Fools: Merasmus' bomb, watermelon cash.
// The bomb is drawn 3 times its size; a cash pack gets a random turn.
//
// Looks only. titan sets the model, which also gives the pickup the new
// model's box. Here only the model players are sent changes (m_nModelIndex,
// as the Smissmas hat does): the server keeps the stock model and box, so
// pickup, value, carrying, upgrades and the HUD icons stay TF2's own.
//
// Which holiday: renown_seasonal_models "auto" (the default) follows the
// season Renown already knows. Smissmas while IsRenownSmissmasOn()
// (smissmas.inc: renown_smissmas, the API's "winter" theme, else December
// to 7 January). Halloween while the API's theme is "halloween", and before
// it answers October to 7 November (UTC, the dates of announcements.inc and
// titan). April Fools on 1 to 8 April (UTC, titan's dates: the API has no
// theme for it). "off" turns it off; "christmas", "halloween" or
// "aprilfools" forces one, for a test server.
//
// Every bomb players see: on MvM maps and on Attack on Teufort too, where the
// robots carry the map's intel (titan leaves AOT out). Not the hidden flags
// the robots walk to: Renown's markers and AOT's.

#define RENOWN_HOLIDAY_LOOKS 4
#define RENOWN_HOLIDAY_BOMB_SCALE 3.0
#define RENOWN_AOT_MARKER_NAME "aot_robot_marker"

enum
{
    HolidayLook_None = 0,
    HolidayLook_Christmas,
    HolidayLook_Halloween,
    HolidayLook_AprilFools,
};

// renown_seasonal_models values; "off" is no look.
char g_RenownHolidayLookIds[RENOWN_HOLIDAY_LOOKS][] =
{
    "off",
    "christmas",
    "halloween",
    "aprilfools",
};

char g_RenownHolidayBombModels[RENOWN_HOLIDAY_LOOKS][] =
{
    "",
    "models/items/gift_festive.mdl",
    "models/props_halloween/jackolantern_02.mdl",
    "models/props_lakeside_event/bomb_temp.mdl",
};

// Each look's cash: g_RenownHolidayCashCount models from g_RenownHolidayCashFirst.
char g_RenownHolidayCashModels[][] =
{
    "models/effects/bday_gib01.mdl",
    "models/effects/bday_gib02.mdl",
    "models/effects/bday_gib03.mdl",
    "models/effects/bday_gib04.mdl",
    "models/props_halloween/halloween_gift.mdl",
    "models/props_junk/watermelon01.mdl",
};
int g_RenownHolidayCashFirst[RENOWN_HOLIDAY_LOOKS] = { 0, 0, 4, 5 };
int g_RenownHolidayCashCount[RENOWN_HOLIDAY_LOOKS] = { 0, 4, 1, 1 };

ConVar g_CvarRenownHolidayLooks;

void InitRenownHolidayLooks()
{
    g_CvarRenownHolidayLooks = CreateConVar("renown_seasonal_models", "auto", "Holiday bomb and cash models (auto: Smissmas, the API's Halloween theme, else 1 October to 7 November, April Fools 1 to 8 April UTC; off; christmas; halloween; aprilfools)");
    g_CvarRenownHolidayLooks.AddChangeHook(OnRenownHolidayLooksChanged);
    HookEventEx("mvm_begin_wave", Event_RenownHolidayWaveBegin, EventHookMode_PostNoCopy);
    RegAdminCmd("sm_renown_seasonal", CommandRenownSeasonal, ADMFLAG_GENERIC, "List the holiday look and the model of every bomb and cash pack");
}

void PrecacheRenownHolidayLooks()
{
    for (int look = HolidayLook_Christmas; look < RENOWN_HOLIDAY_LOOKS; look++)
    {
        PrecacheModel(g_RenownHolidayBombModels[look], true);
    }
    for (int index = 0; index < sizeof(g_RenownHolidayCashModels); index++)
    {
        PrecacheModel(g_RenownHolidayCashModels[index], true);
    }
}

// The look. mode is renown_seasonal_models; smissmas is IsRenownSmissmasOn();
// apiTheme the API's theme, or empty when it has not answered; month and day
// are today's, UTC. A mode it does not know is auto.
int RenownHolidayLookDecision(const char[] mode, bool smissmas, const char[] apiTheme, int month, int day)
{
    for (int look = 0; look < RENOWN_HOLIDAY_LOOKS; look++)
    {
        if (StrEqual(mode, g_RenownHolidayLookIds[look], false))
        {
            return look;
        }
    }
    if (smissmas)
    {
        return HolidayLook_Christmas;
    }
    bool halloween = apiTheme[0] != '\0' ? StrEqual(apiTheme, "halloween", false) : (month == 10 || (month == 11 && day <= 7));
    if (halloween)
    {
        return HolidayLook_Halloween;
    }
    if (month == 4 && day <= 8)
    {
        return HolidayLook_AprilFools;
    }
    return HolidayLook_None;
}

int GetRenownHolidayLook()
{
    char mode[16] = "auto";
    if (g_CvarRenownHolidayLooks != null)
    {
        g_CvarRenownHolidayLooks.GetString(mode, sizeof(mode));
    }
    int month, day;
    RenownUtcMonthDay(GetTime(), month, day);
    return RenownHolidayLookDecision(mode, IsRenownSmissmasOn(), g_RenownSmissmasApiTheme, month, day);
}

// A flag players see as the bomb: not hidden, and not a marker the robots
// walk to (Renown's or AOT's).
bool IsRenownHolidayBomb(bool marker, bool hidden, const char[] targetname)
{
    return !marker && !hidden && !StrEqual(targetname, RENOWN_AOT_MARKER_NAME);
}

bool IsRenownHolidayBombEntity(int flag)
{
    char targetname[64];
    GetEntPropString(flag, Prop_Data, "m_iName", targetname, sizeof(targetname));
    return IsRenownHolidayBomb(IsRenownRobotMarker(flag), GetEntityRenderMode(flag) == RENDER_NONE, targetname);
}

// A pack TF2 already paid out (m_bDistributed) keeps its look, as on titan.
bool ShouldRenownDressHolidayCash(int look, bool distributed)
{
    return look != HolidayLook_None && !distributed;
}

// The bomb in the look's dress, or back in its own when the look is none.
void DressRenownHolidayBomb(int flag, int look)
{
    if (look == HolidayLook_None)
    {
        UndressRenownHolidayBomb(flag);
        return;
    }
    SetEntProp(flag, Prop_Send, "m_nModelIndex", PrecacheModel(g_RenownHolidayBombModels[look], true));
    SetEntPropFloat(flag, Prop_Send, "m_flModelScale", RENOWN_HOLIDAY_BOMB_SCALE);
}

// Only a bomb this file dressed: the server's own model name is still the stock one.
void UndressRenownHolidayBomb(int flag)
{
    int sent = GetEntProp(flag, Prop_Send, "m_nModelIndex");
    for (int look = HolidayLook_Christmas; look < RENOWN_HOLIDAY_LOOKS; look++)
    {
        if (sent == PrecacheModel(g_RenownHolidayBombModels[look], true))
        {
            char model[PLATFORM_MAX_PATH];
            GetEntPropString(flag, Prop_Data, "m_ModelName", model, sizeof(model));
            SetEntProp(flag, Prop_Send, "m_nModelIndex", PrecacheModel(model, true));
            SetEntPropFloat(flag, Prop_Send, "m_flModelScale", 1.0);
            return;
        }
    }
}

void DressRenownHolidayCash(int pack, int look)
{
    float angles[3];
    angles[1] = GetRandomFloat(0.0, 360.0);
    TeleportEntity(pack, NULL_VECTOR, angles, NULL_VECTOR);
    int pick = g_RenownHolidayCashFirst[look] + GetRandomInt(0, g_RenownHolidayCashCount[look] - 1);
    SetEntProp(pack, Prop_Send, "m_nModelIndex", PrecacheModel(g_RenownHolidayCashModels[pick], true));
}

// Every bomb on the map, at a wave's start, when the look changes and when
// the API names the season.
void ApplyRenownHolidayBombs()
{
    if (!IsRenownMvmRuntime())
    {
        return;
    }
    int look = GetRenownHolidayLook();
    int flag = -1;
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1)
    {
        if (IsRenownHolidayBombEntity(flag))
        {
            DressRenownHolidayBomb(flag, look);
        }
    }
}

public void Event_RenownHolidayWaveBegin(Event event, const char[] name, bool dontBroadcast)
{
    ApplyRenownHolidayBombs();
}

public void OnRenownHolidayLooksChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    ApplyRenownHolidayBombs();
}

// From HandleRenownEntityCreated (revives.inc): a bomb after a round restart,
// and every cash pack as it drops.
void HandleRenownHolidayEntityCreated(int entity, const char[] classname)
{
    if (entity <= MaxClients)
    {
        return;
    }
    if (StrEqual(classname, "item_teamflag"))
    {
        SDKHook(entity, SDKHook_SpawnPost, OnRenownHolidayBombSpawned);
    }
    else if (strncmp(classname, "item_currencypack", 17) == 0)
    {
        SDKHook(entity, SDKHook_SpawnPost, OnRenownHolidayCashSpawned);
    }
}

// A frame later: a marker is hidden only after it spawns.
public void OnRenownHolidayBombSpawned(int flag)
{
    SDKUnhook(flag, SDKHook_SpawnPost, OnRenownHolidayBombSpawned);
    RequestFrame(Frame_RenownHolidayBomb, EntIndexToEntRef(flag));
}

public void Frame_RenownHolidayBomb(int ref)
{
    int flag = EntRefToEntIndex(ref);
    if (flag == INVALID_ENT_REFERENCE || !IsRenownMvmRuntime() || !IsRenownHolidayBombEntity(flag))
    {
        return;
    }
    int look = GetRenownHolidayLook();
    if (look != HolidayLook_None)
    {
        DressRenownHolidayBomb(flag, look);
    }
}

public void OnRenownHolidayCashSpawned(int pack)
{
    SDKUnhook(pack, SDKHook_SpawnPost, OnRenownHolidayCashSpawned);
    bool distributed = HasEntProp(pack, Prop_Send, "m_bDistributed") && GetEntProp(pack, Prop_Send, "m_bDistributed") != 0;
    int look = GetRenownHolidayLook();
    if (ShouldRenownDressHolidayCash(look, distributed))
    {
        DressRenownHolidayCash(pack, look);
    }
}

// The model players are sent, by its precache index.
void GetRenownSentModel(int entity, char[] model, int maxlen)
{
    model[0] = '\0';
    int table = FindStringTable("modelprecache");
    int index = GetEntProp(entity, Prop_Send, "m_nModelIndex");
    if (table != INVALID_STRING_TABLE && index >= 0 && index < GetStringTableNumStrings(table))
    {
        ReadStringTable(table, index, model, maxlen);
    }
}

public Action CommandRenownSeasonal(int client, int args)
{
    RenownReply(client, "Sent to your console");
    int look = GetRenownHolidayLook();
    char mode[16], theme[RENOWN_SMISSMAS_THEME_LENGTH] = "none", model[PLATFORM_MAX_PATH], targetname[64];
    g_CvarRenownHolidayLooks.GetString(mode, sizeof(mode));
    if (g_RenownSmissmasApiTheme[0] != '\0')
    {
        strcopy(theme, sizeof(theme), g_RenownSmissmasApiTheme);
    }
    int month, day;
    RenownUtcMonthDay(GetTime(), month, day);
    RenownConsole(client, "Holiday look %s (renown_seasonal_models %s, Smissmas %s, API theme %s, UTC %02d-%02d)", g_RenownHolidayLookIds[look], mode, IsRenownSmissmasOn() ? "on" : "off", theme, month, day);
    RenownConsole(client, "Bomb %s, %d cash model(s), MvM or AOT %s", look == HolidayLook_None ? "stock" : "holiday", g_RenownHolidayCashCount[look], IsRenownMvmRuntime() ? "yes" : "no");
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "item_teamflag")) != -1)
    {
        GetRenownSentModel(entity, model, sizeof(model));
        GetEntPropString(entity, Prop_Data, "m_iName", targetname, sizeof(targetname));
        RenownConsole(client, "flag %d '%s': %s scale %.2f%s", entity, targetname, model, GetEntPropFloat(entity, Prop_Send, "m_flModelScale"), IsRenownHolidayBombEntity(entity) ? "" : " (marker, left as it is)");
    }
    char classname[64];
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "item_currencypack_*")) != -1)
    {
        GetRenownSentModel(entity, model, sizeof(model));
        GetEntityClassname(entity, classname, sizeof(classname));
        RenownConsole(client, "cash %d %s: %s", entity, classname, model);
    }
    return Plugin_Handled;
}

#if defined RENOWN_TESTS
#include "renown/seasonal_models_tests.inc"
#endif
