#if defined _RENOWN_SELFTEST_SEASON_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_SEASON_INCLUDED

// AOT self-test: the bomb and the cash in holiday dress
// (renown/seasonal_models.inc), on the bomb a robot carries and the packs
// robots drop in a real wave.
// Included from renown_aot_selftest.sp.
//
// Renown says which look is on (sm_renown_seasonal: the date, or the season
// its API names); the models each look must show are written here again, so a
// wrong table in the plugin fails. Run the server at another date to check
// another holiday.

char g_SeasonHeader[160];     // Renown's own line: look, mode, UTC date
char g_SeasonBomb[PLATFORM_MAX_PATH];
float g_SeasonBombScale;
int g_SeasonBombs;            // bombs robots took
int g_SeasonBombsWrong;
int g_SeasonPacks;            // packs dropped, not paid out already
int g_SeasonPacksWrong;
char g_SeasonPack[PLATFORM_MAX_PATH];
char g_SeasonPackWrong[PLATFORM_MAX_PATH];

void ResetSeasonWave()
{
    g_SeasonHeader[0] = '\0';
    g_SeasonBomb[0] = '\0';
    g_SeasonPack[0] = '\0';
    g_SeasonPackWrong[0] = '\0';
    g_SeasonBombScale = 0.0;
    g_SeasonBombs = 0;
    g_SeasonBombsWrong = 0;
    g_SeasonPacks = 0;
    g_SeasonPacksWrong = 0;
    char answer[2048];
    ServerCommandEx(answer, sizeof(answer), "sm_renown_seasonal");
    int at = StrContains(answer, "Holiday look ");
    if (at != -1)
    {
        strcopy(g_SeasonHeader, sizeof(g_SeasonHeader), answer[at]);
        int end = FindCharInString(g_SeasonHeader, '\n');
        if (end != -1)
        {
            g_SeasonHeader[end] = '\0';
        }
        TrimString(g_SeasonHeader);
    }
}

bool IsSeasonLook(const char[] look)
{
    char start[48];
    FormatEx(start, sizeof(start), "Holiday look %s ", look);
    return StrContains(g_SeasonHeader, start) == 0;
}

// The model players are sent, not the one the server keeps.
void SeasonSentModel(int entity, char[] model, int maxlen)
{
    model[0] = '\0';
    int table = FindStringTable("modelprecache");
    int index = GetEntProp(entity, Prop_Send, "m_nModelIndex");
    if (table != INVALID_STRING_TABLE && index >= 0 && index < GetStringTableNumStrings(table))
    {
        ReadStringTable(table, index, model, maxlen);
    }
}

bool IsSeasonBombModel(const char[] model, float scale)
{
    bool big = FloatAbs(scale - 3.0) < 0.01;
    if (IsSeasonLook("christmas"))
    {
        return big && StrEqual(model, "models/items/gift_festive.mdl");
    }
    if (IsSeasonLook("halloween"))
    {
        return big && StrEqual(model, "models/props_halloween/jackolantern_02.mdl");
    }
    if (IsSeasonLook("aprilfools"))
    {
        return big && StrEqual(model, "models/props_lakeside_event/bomb_temp.mdl");
    }
    return !big && StrContains(model, "gift_festive") == -1 && StrContains(model, "jackolantern") == -1 && StrContains(model, "bomb_temp") == -1;
}

bool IsSeasonCashModel(const char[] model)
{
    if (IsSeasonLook("christmas"))
    {
        return strncmp(model, "models/effects/bday_gib0", 24) == 0;
    }
    if (IsSeasonLook("halloween"))
    {
        return StrEqual(model, "models/props_halloween/halloween_gift.mdl");
    }
    if (IsSeasonLook("aprilfools"))
    {
        return StrEqual(model, "models/props_junk/watermelon01.mdl");
    }
    return StrContains(model, "bday_gib") == -1 && StrContains(model, "halloween_gift") == -1 && StrContains(model, "watermelon") == -1;
}

// A robot took the bomb, or the map's intel on an AOT map.
void NoteSeasonBomb(int flag)
{
    char model[PLATFORM_MAX_PATH];
    SeasonSentModel(flag, model, sizeof(model));
    float scale = GetEntPropFloat(flag, Prop_Send, "m_flModelScale");
    g_SeasonBombs++;
    bool right = IsSeasonBombModel(model, scale);
    if (!right)
    {
        g_SeasonBombsWrong++;
    }
    if (g_SeasonBomb[0] == '\0' || !right)
    {
        strcopy(g_SeasonBomb, sizeof(g_SeasonBomb), model);
        g_SeasonBombScale = scale;
    }
}

// Called as a pack is made: it has its model a frame later.
void NoteSeasonCash(int entity)
{
    RequestFrame(Frame_SeasonCash, EntIndexToEntRef(entity));
}

public void Frame_SeasonCash(int ref)
{
    int pack = EntRefToEntIndex(ref);
    if (pack == INVALID_ENT_REFERENCE || !IsValidEntity(pack))
    {
        return;
    }
    // Paid out already (a Sniper's kill): it keeps TF2's look.
    if (HasEntProp(pack, Prop_Send, "m_bDistributed") && GetEntProp(pack, Prop_Send, "m_bDistributed"))
    {
        return;
    }
    char model[PLATFORM_MAX_PATH];
    SeasonSentModel(pack, model, sizeof(model));
    g_SeasonPacks++;
    if (!IsSeasonCashModel(model))
    {
        g_SeasonPacksWrong++;
        strcopy(g_SeasonPackWrong, sizeof(g_SeasonPackWrong), model);
    }
    // Each different model once: Smissmas has four.
    if (StrContains(g_SeasonPack, model) == -1)
    {
        Format(g_SeasonPack, sizeof(g_SeasonPack), "%s%s%s", g_SeasonPack, g_SeasonPack[0] != '\0' ? ", " : "", model);
    }
}

void SeasonResult()
{
    char name[64];
    FormatEx(name, sizeof(name), "%s holiday look", g_WaveCheck);
    if (g_SeasonHeader[0] == '\0')
    {
        Result("FAIL", name, "sm_renown_seasonal gave no look");
        return;
    }
    if (g_SeasonBombs == 0 && g_SeasonPacks == 0)
    {
        Result("WARN", name, "no robot took the bomb and no cash dropped. %s", g_SeasonHeader);
        return;
    }
    bool right = g_SeasonBombsWrong == 0 && g_SeasonPacksWrong == 0;
    Result(right ? "PASS" : "FAIL", name, "bomb taken %d times as %s at %.1fx (%d wrong); %d cash packs as %s (%d wrong %s). %s",
        g_SeasonBombs, g_SeasonBomb, g_SeasonBombScale, g_SeasonBombsWrong,
        g_SeasonPacks, g_SeasonPack, g_SeasonPacksWrong, g_SeasonPackWrong, g_SeasonHeader);
}
