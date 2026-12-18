#if defined _RENOWN_ANNOUNCEMENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ANNOUNCEMENTS_INCLUDED

#define RENOWN_CIVILIAN_MODEL "models/player/civilian/civilian.mdl"

enum RenownSeasonalEvent
{
    Seasonal_Foundry,
    Seasonal_Halloween,
    Seasonal_Summer,
    Seasonal_Winter,
    Seasonal_Count,
};

char g_RenownSeasonalModels[Seasonal_Count][] =
{
    "models/player/engineer.mdl",
    "models/bots/skeleton_sniper/skeleton_sniper.mdl",
    "models/player/scout.mdl",
    "models/player/heavy.mdl",
};

char g_RenownSeasonalLabels[Seasonal_Count][] =
{
    "Foundry cycle",
    "Scream Fortress",
    "Summer operation",
    "Smissmas operation",
};

char g_RenownSeasonalAnnouncements[Seasonal_Count][] =
{
    // FormatRenownSeasonalAnnouncement puts the season's name above it.
    "Stock MvM maps lead the rotation\nEvery picked-up credit is XP",
    "SCREAM FORTRESS IS LIVE\nSpell drops are active\nSeasonal contracts are in rotation",
    "SUMMER OPERATION IS LIVE\nBonus events can flare up at any time\nCheck the portal for today's map",
    "SMISSMAS SUPPLY IS IN\nWinter cosmetics and contracts are active\nThe next Mission is ready",
};

char g_RenownCivilianDownloads[][] =
{
    "materials/models/player/civilian_vip/civilian_blue.vmt",
    "materials/models/player/civilian_vip/civilian_blue.vtf",
    "materials/models/player/civilian_vip/civilian_hands.vmt",
    "materials/models/player/civilian_vip/civilian_normal.vtf",
    "materials/models/player/civilian_vip/civilian_red.vmt",
    "materials/models/player/civilian_vip/civilian_red.vtf",
    "materials/models/player/civilian_vip/hwm/civilian_head.vmt",
    "materials/models/player/civilian_vip/hwm/civilian_head.vtf",
    "materials/models/player/civilian_vip/hwm/civilian_head_compress.vtf",
    "materials/models/player/civilian_vip/hwm/civilian_head_exponent.vtf",
    "materials/models/player/civilian_vip/hwm/civilian_head_normal.vtf",
    "materials/models/player/civilian_vip/hwm/civilian_head_stretch.vtf",
    "materials/models/player/civilian_vip/shades/eye.vtf",
    "materials/models/player/civilian_vip/shades/eyeball_invun.vmt",
    "materials/models/player/civilian_vip/shades/eyeball_l.vmt",
    "materials/models/player/civilian_vip/shades/eyeball_r.vmt",
    "models/player/civilian/civilian.dx80.vtx",
    "models/player/civilian/civilian.dx90.vtx",
    "models/player/civilian/civilian.mdl",
    "models/player/civilian/civilian.sw.vtx",
    "models/player/civilian/civilian.vvd",
};

// The Civilian is the one model here that does not ship with TF2: its files
// sit in the server's own tf folder and reach players through the downloads
// table. On a server without them the model is never precached or set, so
// the Courier and the objective Engineers keep their class model instead of
// showing an error model.
bool g_RenownCivilianModelReady;
bool g_RenownCivilianModelWarned;

void PrecacheRenownSeasonalModels()
{
    g_RenownCivilianModelReady = true;
    for (int asset = 0; asset < sizeof(g_RenownCivilianDownloads); asset++)
    {
        if (!FileExists(g_RenownCivilianDownloads[asset], true))
        {
            g_RenownCivilianModelReady = false;
            if (!g_RenownCivilianModelWarned)
            {
                g_RenownCivilianModelWarned = true;
                LogMessage("Renown: Civilian model file %s is missing, escort bots keep their class model", g_RenownCivilianDownloads[asset]);
            }
            break;
        }
    }
    if (g_RenownCivilianModelReady)
    {
        for (int asset = 0; asset < sizeof(g_RenownCivilianDownloads); asset++)
        {
            AddFileToDownloadsTable(g_RenownCivilianDownloads[asset]);
        }
        PrecacheModel(RENOWN_CIVILIAN_MODEL, true);
        LogMessage("Renown: Civilian model ready, %s precached and %d files in the downloads table", RENOWN_CIVILIAN_MODEL, sizeof(g_RenownCivilianDownloads));
    }
    for (int seasonal = 0; seasonal < view_as<int>(Seasonal_Count); seasonal++)
    {
        PrecacheModel(g_RenownSeasonalModels[seasonal], true);
    }
}

// Dresses a bot as the Civilian, when this server has the model. A custom
// model with the classs animations, as TF2s own SetCustomModel input does:
// it stays on through a respawn or a resupply, where a plain SetEntityModel
// falls back to the class model. True when the model is on.
bool SetRenownCivilianModel(int client)
{
    if (!g_RenownCivilianModelReady)
    {
        return false;
    }
    SetVariantString(RENOWN_CIVILIAN_MODEL);
    AcceptEntityInput(client, "SetCustomModel");
    if (HasEntProp(client, Prop_Send, "m_bUseClassAnimations"))
    {
        SetEntProp(client, Prop_Send, "m_bUseClassAnimations", 1);
    }
    return true;
}

RenownSeasonalEvent GetRenownSeasonalEvent()
{
    char monthValue[4], dayValue[4];
    FormatTime(monthValue, sizeof(monthValue), "%m", GetTime());
    FormatTime(dayValue, sizeof(dayValue), "%d", GetTime());
    int month = StringToInt(monthValue);
    int day = StringToInt(dayValue);
    if (month == 10 || (month == 11 && day <= 7)) return Seasonal_Halloween;
    if (month == 12 || (month == 1 && day <= 7)) return Seasonal_Winter;
    if (month == 7 || (month == 8 && day <= 14)) return Seasonal_Summer;
    return Seasonal_Foundry;
}

void ShowRenownAnnouncement(const char[] text)
{
    ShowRenownSharedMessage(text);
    if (g_KeyHintTextMessage < 0)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client))
        {
            continue;
        }
        Handle message = StartMessageOne("KeyHintText", client);
        if (message == null)
        {
            continue;
        }
        if (GetFeatureStatus(FeatureType_Native, "GetUserMessageType") == FeatureStatus_Available && GetUserMessageType() == UM_Protobuf)
        {
            PbAddString(message, "hints", text);
        }
        else
        {
            BfWriteByte(message, 1);
            BfWriteString(message, text);
        }
        EndMessage();
    }
}

void ShowRenownSeasonalAnnouncement()
{
    char seasonLabel[64], announcement[256];
    GetRenownSeasonLabel(seasonLabel, sizeof(seasonLabel));
    FormatRenownSeasonalAnnouncement(GetRenownSeasonalEvent(), seasonLabel, announcement, sizeof(announcement));
    ShowRenownAnnouncement(announcement);
}

// The announcement of a seasonal event. Outside the holidays it says that the
// season in force is live, by the name the API gives it (database.inc), and
// leaves that line out while the API has not named it.
void FormatRenownSeasonalAnnouncement(RenownSeasonalEvent seasonal, const char[] seasonLabel, char[] text, int maxlen)
{
    if (seasonal != Seasonal_Foundry || seasonLabel[0] == '\0')
    {
        FormatEx(text, maxlen, "%s\n%s", g_RenownSeasonalLabels[seasonal], g_RenownSeasonalAnnouncements[seasonal]);
        return;
    }
    char headline[96];
    FormatEx(headline, sizeof(headline), "%s IS LIVE", seasonLabel);
    for (int index = 0; headline[index] != '\0'; index++)
    {
        if (headline[index] >= 'a' && headline[index] <= 'z')
        {
            headline[index] = CharToUpper(headline[index]);
        }
    }
    FormatEx(text, maxlen, "%s\n%s\n%s", g_RenownSeasonalLabels[seasonal], headline, g_RenownSeasonalAnnouncements[seasonal]);
}
