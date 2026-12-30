#if defined _RENOWN_TF_LOADOUT_INCLUDED
#endinput
#endif
#define _RENOWN_TF_LOADOUT_INCLUDED

// The TF2 items a merc wears, for the website's Loadout. Read at spawn and at
// every resupply or loadout change (post_inventory_application), and sent
// with a sync as `tfLoadout` (sync.inc). Per item: the definition index, the
// quality, the weapon slot and, when the optional plugins run, the loadout
// position and the details of tf_loadout_details.inc. No item ids. Bots and
// other fake clients are skipped. Weapon mastery reads the same set for its
// item jobs (weapons_jobs.inc).
//
// In Randomizer the set holds the rolled weapons, for the jobs only: it is
// marked, and a marked set never goes out. The mark stays until his own items
// are read again.
//
// A class goes out only when its set changed since it was last sent, and at
// most once a minute per merc. A change inside the minute waits and goes with
// the first sync after the minute. A sync that fails sends the set again.

#include "renown/tf_loadout_details.inc"

#define RENOWN_TF_LOADOUT_MAX 12
#define RENOWN_TF_LOADOUT_INTERVAL 60
// The engine's flag on an entity that goes at the end of this frame.
#define RENOWN_TF_LOADOUT_REMOVED (1 << 0)

int g_TfLoadoutClass[MAXPLAYERS + 1];
int g_TfLoadoutCount[MAXPLAYERS + 1];
// TF2's weapon slot 0 to 4, or -1 for a wearable.
int g_TfLoadoutSlot[MAXPLAYERS + 1][RENOWN_TF_LOADOUT_MAX];
int g_TfLoadoutDefindex[MAXPLAYERS + 1][RENOWN_TF_LOADOUT_MAX];
int g_TfLoadoutQuality[MAXPLAYERS + 1][RENOWN_TF_LOADOUT_MAX];
int g_TfLoadoutDetail[MAXPLAYERS + 1][RENOWN_TF_LOADOUT_MAX][RenownTfDetail_Count];
char g_TfLoadoutName[MAXPLAYERS + 1][RENOWN_TF_LOADOUT_MAX][RENOWN_TF_LOADOUT_NAME];
// The hash of the set read last, never 0.
int g_TfLoadoutHash[MAXPLAYERS + 1];
// The set was read in Randomizer: not the merc's own loadout.
bool g_TfLoadoutRolled[MAXPLAYERS + 1];
// Per class: the hash of the set last sent (0 for none) and when it went.
int g_TfLoadoutSentHash[MAXPLAYERS + 1][10];
int g_TfLoadoutSentAt[MAXPLAYERS + 1][10];
// The class the last sync carried, so a failed sync sends it again.
int g_TfLoadoutSentClass[MAXPLAYERS + 1];

void InitRenownTfLoadout()
{
    HookEventEx("post_inventory_application", Event_RenownTfLoadout, EventHookMode_Post);
#if defined RENOWN_TESTS
    InitRenownTfLoadoutTests();
#endif
}

void ResetRenownTfLoadoutClient(int client)
{
    g_TfLoadoutClass[client] = 0;
    g_TfLoadoutCount[client] = 0;
    g_TfLoadoutHash[client] = 0;
    g_TfLoadoutRolled[client] = false;
    g_TfLoadoutSentClass[client] = 0;
    for (int classIndex = 0; classIndex < 10; classIndex++)
    {
        g_TfLoadoutSentHash[client][classIndex] = 0;
        g_TfLoadoutSentAt[client][classIndex] = 0;
    }
}

public void Event_RenownTfLoadout(Event event, const char[] name, bool dontBroadcast)
{
    // The wearables are in place a frame later.
    RequestFrame(Frame_RenownTfLoadout, event.GetInt("userid"));
}

// Also from GiveRenownRandomizerWeapons (playlist_randomizer.inc).
public void Frame_RenownTfLoadout(any userId)
{
    int client = GetClientOfUserId(userId);
    // Bots and other fake clients are skipped; a test build counts its
    // stand-in merc as a player (IsRenownPlayer).
    if (client <= 0 || !IsRenownPlayer(client) || !IsPlayerAlive(client))
    {
        return;
    }
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex < 1 || classIndex > 9)
    {
        return;
    }
    int count = 0;
    // Weapon slots 0 to 4. The Engineer's toolbox in 5 is not worn.
    for (int slot = 0; slot <= 4; slot++)
    {
        RecordRenownTfItem(client, GetPlayerWeaponSlot(client, slot), slot, classIndex, count);
    }
    // Cosmetics and worn weapons (Gunboats, shields). A Demoman's shield is
    // his secondary.
    char classname[64];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "tf_wearable*")) != -1)
    {
        if (GetEntPropEnt(entity, Prop_Send, "m_hOwnerEntity") != client)
        {
            continue;
        }
        // Randomizer takes worn weapons off in the frame it reads.
        if (HasEntProp(entity, Prop_Data, "m_iEFlags") && (GetEntProp(entity, Prop_Data, "m_iEFlags") & RENOWN_TF_LOADOUT_REMOVED) != 0)
        {
            continue;
        }
        // A Spy's disguise copies and the viewmodel arms are not his items.
        if (HasEntProp(entity, Prop_Send, "m_bDisguiseWearable") && GetEntProp(entity, Prop_Send, "m_bDisguiseWearable"))
        {
            continue;
        }
        GetEntityClassname(entity, classname, sizeof(classname));
        if (StrEqual(classname, "tf_wearable_vm"))
        {
            continue;
        }
        RecordRenownTfItem(client, entity, StrEqual(classname, "tf_wearable_demoshield") ? 1 : -1, classIndex, count);
    }
    g_TfLoadoutClass[client] = classIndex;
    g_TfLoadoutCount[client] = count;
    g_TfLoadoutHash[client] = HashRenownTfLoadout(client);
    g_TfLoadoutRolled[client] = RenownModifierActive(Modifier_Randomizer);
}

void RecordRenownTfItem(int client, int entity, int slot, int classIndex, int &count)
{
    if (count >= RENOWN_TF_LOADOUT_MAX || entity <= MaxClients || !IsValidEntity(entity) || !HasEntProp(entity, Prop_Send, "m_iItemDefinitionIndex"))
    {
        return;
    }
    int defindex = GetEntProp(entity, Prop_Send, "m_iItemDefinitionIndex");
    if (defindex < 0 || defindex > 65535)
    {
        return;
    }
    int quality = HasEntProp(entity, Prop_Send, "m_iEntityQuality") ? GetEntProp(entity, Prop_Send, "m_iEntityQuality") : 0;
    g_TfLoadoutSlot[client][count] = slot;
    g_TfLoadoutDefindex[client][count] = defindex;
    g_TfLoadoutQuality[client][count] = quality >= 0 && quality <= 31 ? quality : 0;
    ReadRenownTfItemDetails(entity, defindex, classIndex, g_TfLoadoutDetail[client][count], g_TfLoadoutName[client][count], RENOWN_TF_LOADOUT_NAME);
    count++;
}

int HashRenownTfStep(int hash, int value)
{
    return (hash ^ value) * 0x01000193;
}

/** FNV-1a over everything read for the merc: equal sets hash equal, never 0. */
int HashRenownTfLoadout(int client)
{
    int hash = HashRenownTfStep(0x811C9DC5, g_TfLoadoutClass[client]);
    for (int index = 0; index < g_TfLoadoutCount[client]; index++)
    {
        hash = HashRenownTfStep(hash, g_TfLoadoutDefindex[client][index]);
        hash = HashRenownTfStep(hash, g_TfLoadoutQuality[client][index]);
        hash = HashRenownTfStep(hash, g_TfLoadoutSlot[client][index]);
        for (int detail = 0; detail < RenownTfDetail_Count; detail++)
        {
            hash = HashRenownTfStep(hash, g_TfLoadoutDetail[client][index][detail]);
        }
        for (int at = 0; g_TfLoadoutName[client][index][at] != '\0'; at++)
        {
            hash = HashRenownTfStep(hash, g_TfLoadoutName[client][index][at] & 0xFF);
        }
        hash = HashRenownTfStep(hash, 0);
    }
    return hash == 0 ? 1 : hash;
}

/** A sync that carried a set did not arrive: send that set again. */
void ForgetRenownTfLoadoutSent(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    int classIndex = g_TfLoadoutSentClass[client];
    if (classIndex >= 1 && classIndex <= 9)
    {
        // The time stays, so the set still goes at most once a minute.
        g_TfLoadoutSentHash[client][classIndex] = 0;
    }
}

/** Whether the class the merc wears is due: his own, changed, and its minute over. */
bool IsRenownTfLoadoutDue(int client, int classIndex, int now)
{
    if (g_TfLoadoutRolled[client] || g_TfLoadoutHash[client] == g_TfLoadoutSentHash[client][classIndex])
    {
        return false;
    }
    int sentAt = g_TfLoadoutSentAt[client][classIndex];
    return sentAt == 0 || now - sentAt >= RENOWN_TF_LOADOUT_INTERVAL;
}

/** Notes that a sync carries the set the merc wears on a class. */
void MarkRenownTfLoadoutSent(int client, int classIndex, int now)
{
    g_TfLoadoutSentHash[client][classIndex] = g_TfLoadoutHash[client];
    g_TfLoadoutSentAt[client][classIndex] = now;
    g_TfLoadoutSentClass[client] = classIndex;
}

#if defined _ripext_included_
// Adds `tfLoadout` to a sync payload when the class the merc wears is due.
void AddRenownTfLoadout(int client, JSONObject payload)
{
    static const char classIds[10][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer" };
    int classIndex = g_TfLoadoutClass[client];
    int now = GetTime();
    if (classIndex < 1 || classIndex > 9 || !IsRenownTfLoadoutDue(client, classIndex, now))
    {
        return;
    }
    JSONObject loadout = new JSONObject();
    loadout.SetString("classId", classIds[classIndex]);
    JSONArray items = new JSONArray();
    for (int index = 0; index < g_TfLoadoutCount[client]; index++)
    {
        if (g_TfLoadoutDetail[client][index][RenownTfDetail_Position] < 0)
        {
            continue;
        }
        JSONObject item = new JSONObject();
        item.SetInt("defindex", g_TfLoadoutDefindex[client][index]);
        item.SetInt("quality", g_TfLoadoutQuality[client][index]);
        item.SetInt("slot", g_TfLoadoutSlot[client][index]);
        AddRenownTfItemDetails(item, g_TfLoadoutDetail[client][index], g_TfLoadoutName[client][index]);
        items.Push(item);
        delete item;
    }
    loadout.Set("items", items);
    delete items;
    payload.Set("tfLoadout", loadout);
    delete loadout;
    MarkRenownTfLoadoutSent(client, classIndex, now);
}

void AddRenownTfItemDetails(JSONObject item, const int[] details, const char[] name)
{
    int position = details[RenownTfDetail_Position];
    if (position > 0)
    {
        item.SetString("position", g_RenownTfPositions[position - 1]);
    }
    for (int detail = RenownTfDetail_Paint; detail <= RenownTfDetail_Style; detail++)
    {
        if (details[detail] > 0)
        {
            item.SetInt(g_RenownTfDetailKeys[detail], details[detail]);
        }
    }
    if (details[RenownTfDetail_Australium] != 0)
    {
        item.SetBool("australium", true);
    }
    if (name[0] != '\0')
    {
        item.SetString("customName", name);
    }
    AddRenownTfStrange(item, details);
}

/** Adds `strange`, the item's own counter first; none without that one. */
void AddRenownTfStrange(JSONObject item, const int[] details)
{
    if (details[RenownTfDetail_Strange + 1] == 0)
    {
        return;
    }
    JSONArray strange = new JSONArray();
    for (int pair = 0; pair < RENOWN_TF_STRANGE_COUNTERS; pair++)
    {
        int type = details[RenownTfDetail_Strange + pair * 2 + 1];
        if (type == 0)
        {
            continue;
        }
        JSONObject counter = new JSONObject();
        counter.SetInt("count", details[RenownTfDetail_Strange + pair * 2]);
        counter.SetInt("type", type - 1);
        strange.Push(counter);
        delete counter;
    }
    item.Set("strange", strange);
    delete strange;
}
#endif

#include "renown/tf_loadout_tests.inc"
