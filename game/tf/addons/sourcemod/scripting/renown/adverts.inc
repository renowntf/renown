#if defined _RENOWN_ADVERTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ADVERTS_INCLUDED

// Timed chat adverts: one line from a short rotation, posted to everyone
// every renown_adverts_interval seconds. The lines live in
// configs/renown_adverts.cfg so a server owner can edit them; the built-in
// list below is used when the file is missing or has no lines.
//
// The timing stays out of the way:
//   - nothing is posted while no human is connected, and the clock starts
//     again when the first human is in, so nobody gets a line on join;
//   - in MvM nothing is posted while a wave runs. A line that falls due in a
//     wave waits for the first tick after the wave ends;
//   - one line at a time: nothing within RENOWN_ADVERTS_QUIET seconds of the
//     clock starting or of a join greeting, so lines never stack.
//
// One entry may be marked "alchemy" "1": the line about hosting your own TF2
// server on Alchemy. Its copy can come from the tentpole calendar
// (adverts_promo.inc). renown_adverts_alchemy 0 drops it entirely.
//
// Line placeholders:
//   {alchemy}  the short link renown.tf/host, which redirects to Alchemy
//              with the live campaign's UTM tags (never shown in chat)
//   {portal}   the Renown portal, from renown_motd_url
// plus the chat tokens of include/renown_chat.inc ({cmd}, {value}, {reset}).

#define RENOWN_ADVERTS_CONFIG "configs/renown_adverts.cfg"
#define RENOWN_ADVERTS_MAX 32
#define RENOWN_ADVERTS_LINE 256
#define RENOWN_ADVERTS_TICK 5.0
// The portal path behind {alchemy}: renown.tf/host.
#define RENOWN_ADVERTS_HOST_PATH "/host"
// Seconds of chat quiet before an advert after the clock starts or a join.
#define RENOWN_ADVERTS_QUIET 60.0

ConVar g_CvarAdverts;
ConVar g_CvarAdvertsInterval;
ConVar g_CvarAdvertsAlchemy;

char g_AdvertTexts[RENOWN_ADVERTS_MAX][RENOWN_ADVERTS_LINE];
bool g_AdvertIsAlchemy[RENOWN_ADVERTS_MAX];
int g_AdvertCount;
int g_AdvertLast = -1;
// Engine time of the last line, or of the moment the clock started again.
float g_AdvertLastAt;
float g_AdvertLastTickAt;
bool g_AdvertHadHumans;
// No advert before this engine time (a join greeting was just posted).
float g_AdvertQuietUntil;

#include "renown/adverts_rules.inc"
#include "renown/adverts_promo.inc"

// The shipped defaults of configs/renown_adverts.cfg. Keep the two in step.
char g_RenownDefaultAdverts[][] =
{
    "Host your own TF2 server: {cmd}{alchemy}{reset}",
    "{cmd}!renown{reset} for your career, {cmd}!guide{reset} for how it all works",
    "Kills, assists, credits and time in a run are XP",
    "{cmd}!rank{reset} shows your place on the boards",
    "{cmd}!callout{reset} marks a place for your squad",
};
bool g_RenownDefaultAdvertIsAlchemy[] = { true, false, false, false, false };

void CreateRenownAdvertsConVars()
{
    g_CvarAdverts = CreateConVar("renown_adverts", "1", "Post a rotating Renown advert line in chat on an interval", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarAdvertsInterval = CreateConVar("renown_adverts_interval", "300", "Seconds between chat adverts (60-3600)", FCVAR_NOTIFY, true, 60.0, true, 3600.0);
    g_CvarAdvertsAlchemy = CreateConVar("renown_adverts_alchemy", "1", "Include the host-your-own-server-on-Alchemy line in the chat adverts", FCVAR_NOTIFY, true, 0.0, true, 1.0);
}

void InitRenownAdverts()
{
    RegAdminCmd("sm_renown_adverts_reload", CommandRenownAdvertsReload, ADMFLAG_CONFIG, "Reload the chat adverts from configs/renown_adverts.cfg");
}

void RenownAdvertsMapStart()
{
    LoadRenownAdverts();
    g_AdvertLastAt = GetEngineTime();
    g_AdvertLastTickAt = g_AdvertLastAt;
    g_AdvertHadHumans = false;
    g_AdvertQuietUntil = 0.0;
    // Dies with the map; the next map start makes a new one.
    CreateTimer(RENOWN_ADVERTS_TICK, Timer_RenownAdvertTick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    ResetRenownAdvertPromo();
}

// After the configs, so renown_api_url is the server's own.
void RenownAdvertsConfigsExecuted()
{
    RequestRenownAdvertPromo(true);
}

public Action CommandRenownAdvertsReload(int client, int args)
{
    LoadRenownAdverts();
    RenownReply(client, "Loaded {value}%d{reset} advert line%s", g_AdvertCount, g_AdvertCount == 1 ? "" : "s");
    return Plugin_Handled;
}

void LoadRenownAdverts()
{
    g_AdvertCount = 0;
    g_AdvertLast = -1;
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), RENOWN_ADVERTS_CONFIG);
    KeyValues adverts = new KeyValues("renown_adverts");
    if (FileExists(path) && adverts.ImportFromFile(path) && adverts.GotoFirstSubKey())
    {
        do
        {
            if (g_AdvertCount >= RENOWN_ADVERTS_MAX)
            {
                LogMessage("Renown: %s has more than %d adverts, the rest are ignored", RENOWN_ADVERTS_CONFIG, RENOWN_ADVERTS_MAX);
                break;
            }
            adverts.GetString("text", g_AdvertTexts[g_AdvertCount], sizeof(g_AdvertTexts[]));
            TrimString(g_AdvertTexts[g_AdvertCount]);
            if (g_AdvertTexts[g_AdvertCount][0] == '\0')
            {
                continue;
            }
            g_AdvertIsAlchemy[g_AdvertCount] = adverts.GetNum("alchemy", 0) != 0;
            g_AdvertCount++;
        }
        while (adverts.GotoNextKey());
    }
    delete adverts;
    if (g_AdvertCount > 0)
    {
        return;
    }
    for (int index = 0; index < sizeof(g_RenownDefaultAdverts); index++)
    {
        strcopy(g_AdvertTexts[index], sizeof(g_AdvertTexts[]), g_RenownDefaultAdverts[index]);
        g_AdvertIsAlchemy[index] = g_RenownDefaultAdvertIsAlchemy[index];
    }
    g_AdvertCount = sizeof(g_RenownDefaultAdverts);
}

// ---- Posting -----------------------------------------------------------------

int CountRenownAdvertHumans()
{
    int humans = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        // Bots, SourceTV and replay are fake clients, so they do not count.
        if (IsRenownChatTarget(client))
        {
            humans++;
        }
    }
    return humans;
}

bool IsRenownAdvertAlchemyAllowed()
{
    return g_CvarAdvertsAlchemy.BoolValue && g_AdvertPromoState != AdvertPromo_None;
}

// Holds adverts back for RENOWN_ADVERTS_QUIET seconds, so a line never lands
// on top of a join greeting.
void HoldRenownAdverts()
{
    g_AdvertQuietUntil = GetEngineTime() + RENOWN_ADVERTS_QUIET;
}

void PostRenownAdvert(int index)
{
    char raw[RENOWN_ADVERTS_LINE], portal[256], line[RENOWN_CHAT_LENGTH];
    if (g_AdvertIsAlchemy[index] && g_AdvertPromoState == AdvertPromo_Live)
    {
        // The calendar's headline with the short link. Its UTM tags stay
        // behind the renown.tf/host redirect.
        BuildRenownAdvertPromoLine(g_AdvertPromoHeadline, raw, sizeof(raw));
    }
    else
    {
        strcopy(raw, sizeof(raw), g_AdvertTexts[index]);
    }
    GetRenownPortalUrl(portal, sizeof(portal));
    FormatRenownAdvertLine(raw, portal, line, sizeof(line));
    RenownChatAll(line);
}

int FindRenownAlchemyAdvert()
{
    for (int index = 0; index < g_AdvertCount; index++)
    {
        if (g_AdvertIsAlchemy[index])
        {
            return index;
        }
    }
    return -1;
}

public Action Timer_RenownAdvertTick(Handle timer)
{
    float now = GetEngineTime();
    // A long gap means the server slept while empty: start over.
    bool slept = now - g_AdvertLastTickAt > RENOWN_ADVERTS_TICK * 3.0;
    g_AdvertLastTickAt = now;
    int humans = CountRenownAdvertHumans();
    if (humans == 0 || slept || !g_AdvertHadHumans)
    {
        // The clock starts when the first human is in, so nobody gets a
        // line the moment they join.
        g_AdvertHadHumans = humans > 0;
        g_AdvertLastAt = now;
        return Plugin_Continue;
    }
    if (!g_CvarAdverts.BoolValue || IsRenownMvmWaveRunning() || now < g_AdvertQuietUntil || now - g_AdvertLastAt < RENOWN_ADVERTS_QUIET)
    {
        return Plugin_Continue;
    }
    if (g_AdvertLoudPending)
    {
        g_AdvertLoudPending = false;
        int alchemy = FindRenownAlchemyAdvert();
        if (alchemy != -1 && g_AdvertPromoState == AdvertPromo_Live && IsRenownAdvertAlchemyAllowed())
        {
            PostRenownAdvert(alchemy);
            g_AdvertLastAt = now;
            return Plugin_Continue;
        }
    }
    if (!IsRenownAdvertDue(true, humans, false, now - g_AdvertLastAt, g_CvarAdvertsInterval.FloatValue))
    {
        return Plugin_Continue;
    }
    g_AdvertLastAt = now;
    int index = NextRenownAdvertIndex(g_AdvertIsAlchemy, g_AdvertCount, g_AdvertLast, IsRenownAdvertAlchemyAllowed());
    if (index == -1)
    {
        return Plugin_Continue;
    }
    g_AdvertLast = index;
    PostRenownAdvert(index);
    return Plugin_Continue;
}

#include "renown/adverts_tests.inc"
