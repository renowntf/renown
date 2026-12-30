#if defined _RENOWN_PLAYLIST_RANDOMIZER_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_RANDOMIZER_INCLUDED

// Randomizer (#195): every merc spawns as a random class with random weapons
// of that class. Robots and Defender Bots keep what they have.
//
// - The roll comes with the first spawn and with every death. A spawn without a
//   death (a lost wave, the station's Refund button) keeps it, so nobody rolls
//   again for free.
// - Rolled weapons are entities on the merc. Nothing is written to a loadout,
//   so his own weapons are back as soon as the modifier is off. Their item
//   jobs count, and the website never gets them (tf_loadout.inc).
// - His upgrades are refunded each time (playlist_randomizer_upgrades.inc).
// - A resupply locker would hand his own weapons back, so it only heals,
//   refills ammo and puts fires out.
// Included from playlist_play_modifiers.inc.

// TF2's real clip sizes. Optional: without it a weapon keeps its first clip.
#tryinclude <tf2utils>

#include "renown/playlist_randomizer_weapons.inc"
#include "renown/playlist_randomizer_upgrades.inc"

#define RENOWN_RANDOMIZER_LOCKER_SOUND "Regenerate.Touch"
// m_iEntityQuality of a plain unlock, the engine's "Unique".
#define RENOWN_RANDOMIZER_QUALITY 6
// TF2's last common ammo type. Jars, cleavers and lunch come after it.
#define RENOWN_RANDOMIZER_METAL 3

ConVar g_CvarRandomizerLockerSeconds;

// This merc's roll: the class (unknown before the first one) and a row of
// g_RenownRandomizerWeapons per slot, -1 for a slot that stays his own.
TFClassType g_RandomizerClass[MAXPLAYERS + 1];
int g_RandomizerRow[MAXPLAYERS + 1][RENOWN_RANDOMIZER_SLOTS];
// The rolled weapons are in his hands.
bool g_RandomizerHeld[MAXPLAYERS + 1];
// He was told about this roll.
bool g_RandomizerTold[MAXPLAYERS + 1];
float g_RandomizerLockerAt[MAXPLAYERS + 1];

void CreateRenownRandomizerConVars()
{
    g_CvarRandomizerLockerSeconds = CreateConVar("renown_randomizer_locker_seconds", "3", "Randomizer: seconds between two refills of one merc at a resupply locker", _, true, 0.5, true, 60.0);
}

void ForgetRenownRandomizerClient(int client)
{
    g_RandomizerClass[client] = TFClass_Unknown;
    g_RandomizerHeld[client] = false;
    g_RandomizerTold[client] = false;
    g_RandomizerLockerAt[client] = 0.0;
    ForgetRenownRandomizerSpend(client);
}

// ---- The roll ------------------------------------------------------------------

// A class other than the last one, and a weapon for each slot of it.
void RollRenownRandomizer(int client)
{
    int last = view_as<int>(g_RandomizerClass[client]);
    int count = view_as<int>(TFClass_Engineer);
    int next = last < 1 ? GetRandomInt(1, count) : (last - 1 + GetRandomInt(1, count - 1)) % count + 1;
    g_RandomizerClass[client] = view_as<TFClassType>(next);
    g_RandomizerTold[client] = false;
    g_RandomizerHeld[client] = false;
    for (int slot = 0; slot < RENOWN_RANDOMIZER_SLOTS; slot++)
    {
        g_RandomizerRow[client][slot] = PickRenownRandomizerWeapon(next, slot);
    }
}

// From a merc's real death. TF2 spawns the class it finds here, so the next
// life starts right and nobody spawns twice.
void OnRenownRandomizerMercDeath(int client)
{
    if (!RenownModifierActive(Modifier_Randomizer) || !IsRenownRobotMerc(client))
    {
        return;
    }
    RollRenownRandomizer(client);
    SetEntProp(client, Prop_Send, "m_iDesiredPlayerClass", view_as<int>(g_RandomizerClass[client]));
}

// A moment after a spawn. True when the merc held another class and spawned
// again: this runs once more for that spawn.
bool ApplyRenownRandomizer(int client)
{
    if (!RenownModifierActive(Modifier_Randomizer))
    {
        return false;
    }
    if (g_RandomizerClass[client] == TFClass_Unknown)
    {
        RollRenownRandomizer(client);
    }
    TFClassType wanted = g_RandomizerClass[client];
    if (TF2_GetPlayerClass(client) != wanted)
    {
        if (GetGameTime() < g_RenownClassFixAt[client])
        {
            return false;
        }
        g_RenownClassFixAt[client] = GetGameTime() + RENOWN_CLASS_FIX_SECONDS;
        RespawnRenownRandomizerMerc(client, wanted);
        return true;
    }
    if (!g_RandomizerHeld[client])
    {
        GiveRenownRandomizerWeapons(client);
    }
    return false;
}

// Spawned again as the class. With Field Respawn they stay where they stood.
void RespawnRenownRandomizerMerc(int client, TFClassType wanted)
{
    float origin[3], angles[3], still[3];
    GetClientAbsOrigin(client, origin);
    GetClientEyeAngles(client, angles);
    SetEntProp(client, Prop_Send, "m_iDesiredPlayerClass", view_as<int>(wanted));
    TF2_RespawnPlayer(client);
    if (IsRenownFieldRespawnOn() && IsPlayerAlive(client))
    {
        TeleportEntity(client, origin, angles, still);
        TF2_AddCondition(client, TFCond_UberchargedHidden, RENOWN_FIELD_RESPAWN_COVER);
    }
}

// ---- The weapons -----------------------------------------------------------------

void GiveRenownRandomizerWeapons(int client)
{
    // First, while TF2 still finds the upgrades on his weapons.
    int refund = RefundRenownRandomizerUpgrades(client);
    RemoveRenownWornWeapons(client);
    char names[RENOWN_RANDOMIZER_SLOTS * (RENOWN_RANDOMIZER_NAME + 2)];
    char first[48];
    int given = 0;
    RenownRandomizerWeapon rolled;
    for (int slot = 0; slot < RENOWN_RANDOMIZER_SLOTS; slot++)
    {
        int row = g_RandomizerRow[client][slot];
        if (row < 0)
        {
            continue;
        }
        ReadRenownRandomizerWeapon(row, rolled);
        int weapon = CreateRenownMercWeapon(client, rolled.classname, rolled.defindex, slot);
        if (weapon == -1)
        {
            // His own weapon stays in the slot.
            LogMessage("Renown Randomizer could not make a %s (%d)", rolled.name, rolled.defindex);
            continue;
        }
        given++;
        FillRenownMercWeapon(client, weapon, rolled.defindex);
        Format(names, sizeof(names), "%s%s%s", names, names[0] == '\0' ? "" : ", ", rolled.name);
        if (first[0] == '\0')
        {
            strcopy(first, sizeof(first), rolled.classname);
        }
    }
    g_RandomizerHeld[client] = true;
    // TF2 tells of its own weapons only, so the sheen and gold he picked go on
    // the rolled ones here (weapon_looks.inc).
    DressRenownWeaponLooks(client);
    // Weapon mastery counts the item jobs of what he holds now.
    Frame_RenownTfLoadout(GetClientUserId(client));
    HookRenownRandomizerLockers();
    if (first[0] != '\0')
    {
        FakeClientCommand(client, "use %s", first);
    }
    int health = GetRenownClientMaxHealth(client);
    if (health > 0)
    {
        SetEntityHealth(client, health);
    }
    if (g_RandomizerTold[client])
    {
        return;
    }
    g_RandomizerTold[client] = true;
    char playing[32];
    strcopy(playing, sizeof(playing), g_RenownClassLabels[view_as<int>(g_RandomizerClass[client])]);
    RenownChat(client, "Randomizer: this life you play {value}%s{reset} with %s", playing, names);
    if (refund > 0)
    {
        RenownChat(client, "Your upgrades came back as {value}%d{reset} credits", refund);
    }
    LogMessage("Renown Randomizer: a merc spawned as %s with %d rolled weapons (%s), %d credits refunded", playing, given, names, refund);
}

// Makes the weapon, then takes the old one out of the slot (-1: takes none out)
// and puts the new one in the merc's hands. -1 when TF2 made none.
int CreateRenownMercWeapon(int client, const char[] classname, int defindex, int slot)
{
    int weapon = CreateEntityByName(classname);
    if (weapon == -1)
    {
        return -1;
    }
    SetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex", defindex);
    SetEntProp(weapon, Prop_Send, "m_iEntityLevel", 1);
    SetEntProp(weapon, Prop_Send, "m_iEntityQuality", RENOWN_RANDOMIZER_QUALITY);
    SetEntProp(weapon, Prop_Send, "m_bInitialized", 1);
    if (HasEntProp(weapon, Prop_Send, "m_iAccountID"))
    {
        SetEntProp(weapon, Prop_Send, "m_iAccountID", GetSteamAccountID(client, false));
    }
    if (!DispatchSpawn(weapon) || !IsValidEntity(weapon))
    {
        return -1;
    }
    if (HasEntProp(weapon, Prop_Send, "m_bValidatedAttachedEntity"))
    {
        // Without it, everyone but the merc sees empty hands.
        SetEntProp(weapon, Prop_Send, "m_bValidatedAttachedEntity", 1);
    }
    if (slot >= 0)
    {
        TF2_RemoveWeaponSlot(client, slot);
    }
    EquipPlayerWeapon(client, weapon);
    return weapon;
}

// A full clip and full reserve ammo.
void FillRenownMercWeapon(int client, int weapon, int defindex)
{
#if defined __nosoop_tf2_utils_included
    if (defindex != RENOWN_BEGGARS_BAZOOKA && HasEntProp(weapon, Prop_Send, "m_iClip1") && GetFeatureStatus(FeatureType_Native, "TF2Util_GetWeaponMaxClip") == FeatureStatus_Available)
    {
        int clip = TF2Util_GetWeaponMaxClip(weapon);
        if (clip > 0)
        {
            SetEntProp(weapon, Prop_Send, "m_iClip1", clip);
        }
    }
#endif
    KeepRenownMercAmmo(client);
    // Things that recharge count in an ammo type of their own.
    int ammo = HasEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType") ? GetEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType") : -1;
    if (ammo > RENOWN_RANDOMIZER_METAL)
    {
        GivePlayerAmmo(client, 1, ammo, true);
    }
}

// Gunboats, shields and the like of his own loadout.
void RemoveRenownWornWeapons(int client)
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "tf_wearable*")) != -1)
    {
        if (GetEntPropEnt(entity, Prop_Send, "m_hOwnerEntity") != client || !HasEntProp(entity, Prop_Send, "m_iItemDefinitionIndex"))
        {
            continue;
        }
        if (IsRenownWornWeapon(GetEntProp(entity, Prop_Send, "m_iItemDefinitionIndex")))
        {
            TF2_RemoveWearable(client, entity);
        }
    }
}

// The modifier went off with the merc on the map: the credits of his upgrades,
// then TF2 hands his own loadout back.
void ClearRenownRandomizer(int client)
{
    if (g_RandomizerClass[client] != TFClass_Unknown && IsClientInGame(client))
    {
        RefundRenownRandomizerUpgrades(client);
        if (g_RandomizerHeld[client] && IsPlayerAlive(client))
        {
            // TF2 keeps a weapon of the same kind as his own, so the rolled
            // ones go first.
            for (int slot = 0; slot < RENOWN_RANDOMIZER_SLOTS; slot++)
            {
                if (g_RandomizerRow[client][slot] >= 0)
                {
                    TF2_RemoveWeaponSlot(client, slot);
                }
            }
            TF2_RegeneratePlayer(client);
        }
        LogMessage("Renown Randomizer is off: a merc has his own weapons back");
    }
    ForgetRenownRandomizerClient(client);
}

// ---- Resupply lockers ----------------------------------------------------------------

// Again on every hand-out: a round restart makes new ones.
void HookRenownRandomizerLockers()
{
    int locker = -1;
    while ((locker = FindEntityByClassname(locker, "func_regenerate")) != -1)
    {
        SDKUnhook(locker, SDKHook_StartTouch, OnRenownRandomizerLocker);
        SDKUnhook(locker, SDKHook_Touch, OnRenownRandomizerLocker);
        SDKHook(locker, SDKHook_StartTouch, OnRenownRandomizerLocker);
        SDKHook(locker, SDKHook_Touch, OnRenownRandomizerLocker);
    }
}

public Action OnRenownRandomizerLocker(int locker, int client)
{
    if (client < 1 || client > MaxClients || !RenownModifierActive(Modifier_Randomizer) || !g_RandomizerHeld[client] || !IsPlayerAlive(client))
    {
        return Plugin_Continue;
    }
    if (GetGameTime() >= g_RandomizerLockerAt[client])
    {
        g_RandomizerLockerAt[client] = GetGameTime() + g_CvarRandomizerLockerSeconds.FloatValue;
        RefillRenownRandomizerMerc(client);
        EmitGameSoundToClient(client, RENOWN_RANDOMIZER_LOCKER_SOUND);
    }
    return Plugin_Handled;
}

void RefillRenownRandomizerMerc(int client)
{
    int health = GetRenownClientMaxHealth(client);
    if (health > GetClientHealth(client))
    {
        SetEntityHealth(client, health);
    }
    TF2_RemoveCondition(client, TFCond_OnFire);
    TF2_RemoveCondition(client, TFCond_Bleeding);
    TF2_RemoveCondition(client, TFCond_Jarated);
    TF2_RemoveCondition(client, TFCond_Milked);
    for (int slot = 0; slot < RENOWN_RANDOMIZER_SLOTS; slot++)
    {
        int weapon = GetPlayerWeaponSlot(client, slot);
        if (weapon > MaxClients && IsValidEntity(weapon))
        {
            FillRenownMercWeapon(client, weapon, GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex"));
        }
    }
}

// ---- The class menu --------------------------------------------------------------------

// True when a merc asks for a class while the dice pick it.
bool HoldRenownRandomizerClass(int client)
{
    if (!RenownModifierActive(Modifier_Randomizer))
    {
        return false;
    }
    RenownChat(client, "Randomizer: every spawn rolls your class and weapons");
    return true;
}
