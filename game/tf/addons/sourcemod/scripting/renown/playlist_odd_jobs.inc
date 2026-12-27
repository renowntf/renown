#if defined _RENOWN_PLAYLIST_ODD_JOBS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_ODD_JOBS_INCLUDED

// Odd Jobs (#196): every weapon a merc holds does one thing better and one
// thing worse, rolled again for each wave. The merc reads it in chat on each
// roll and as a hint when he takes the weapon out. A lost wave keeps the roll.
//
// The attributes go on the weapon entity, so nothing is written to a loadout
// and they leave with the weapon. They are TF2's own names from items_game,
// and none of them is one an upgrade or Renown writes to a weapon.
// Included from playlist_play_modifiers.inc, which runs the tick.

#define RENOWN_ODD_SLOTS 3
// Ticks between two checks that each weapon still has its job.
#define RENOWN_ODD_CHECK_TICKS 8

enum
{
    Odd_Damage,
    Odd_FireRate,
    Odd_Heal,
    Odd_Speed,
    Odd_Fire,
    Odd_Slow,
    Odd_Jump,
    Odd_Weak,
    Odd_Sluggish,
    Odd_Fragile,
    Odd_Sick,
    Odd_Heavy,
    Odd_Hungry,
    Odd_Count
};
// The first of the bad ones.
#define RENOWN_ODD_FIRST_BAD Odd_Weak

char g_OddIds[Odd_Count][] = { "damage", "fire_rate", "heal", "speed", "fire", "slow", "jump", "weak", "sluggish", "fragile", "sick", "heavy", "hungry" };
char g_OddDefaults[Odd_Count][] = { "1.3", "0.75", "25", "4", "1", "0.5", "1.5", "0.8", "1.25", "1.2", "0.7", "1.75", "0.5" };
char g_OddAttributes[Odd_Count][] =
{
    "damage bonus HIDDEN",
    "fire rate bonus HIDDEN",
    "restore health on kill",
    "speed_boost_on_kill",
    "Set DamageType Ignite",
    "slow enemy on hit",
    "increased jump height from weapon",
    "damage bonus HIDDEN",
    "fire rate penalty HIDDEN",
    "dmg taken increased",
    "healing received penalty",
    "deploy time increased",
    "health from packs decreased",
};
char g_OddTexts[Odd_Count][] =
{
    "%d%% more damage",
    "fires %d%% faster",
    "a kill gives back %d%% of your health",
    "a kill speeds you up for %d s",
    "sets robots on fire",
    "%d%% chance to slow a robot on hit",
    "you jump %d%% higher while you hold it",
    "%d%% less damage",
    "fires %d%% slower",
    "you take %d%% more damage",
    "you get %d%% less healing",
    "takes %d%% longer to pull out",
    "health packs give you %d%% less",
};

ConVar g_CvarOddJobs[Odd_Count];
bool g_OddJobsOn;
int g_OddTick;
// A merc's jobs by weapon slot, -1 before the roll.
int g_OddGood[MAXPLAYERS + 1][RENOWN_ODD_SLOTS];
int g_OddBad[MAXPLAYERS + 1][RENOWN_ODD_SLOTS];
bool g_OddRolled[MAXPLAYERS + 1];
bool g_OddTold[MAXPLAYERS + 1];
// The weapon that has the attributes now, and the last one he had in hand.
int g_OddWeapon[MAXPLAYERS + 1][RENOWN_ODD_SLOTS];
int g_OddInHand[MAXPLAYERS + 1];

void CreateRenownOddJobConVars()
{
    char name[48], text[128];
    for (int job = 0; job < Odd_Count; job++)
    {
        FormatEx(name, sizeof(name), "renown_oddjob_%s", g_OddIds[job]);
        FormatEx(text, sizeof(text), "Odd Jobs: the value of TF2's \"%s\" on a weapon", g_OddAttributes[job]);
        g_CvarOddJobs[job] = CreateConVar(name, g_OddDefaults[job], text, _, true, 0.0, true, 100.0);
    }
    ForgetRenownOddJobs();
}

// ---- On and off --------------------------------------------------------------------

void ApplyRenownOddJobs()
{
    if (!g_OddJobsOn)
    {
        g_OddJobsOn = true;
        LogMessage("Renown Odd Jobs are on");
    }
}

// The modifier went off with everyone still on the map.
void ClearRenownOddJobs()
{
    if (!g_OddJobsOn)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client))
        {
            StripRenownOddJobs(client);
        }
    }
    ForgetRenownOddJobs();
    LogMessage("Renown Odd Jobs are off: every weapon is as it was");
}

void ForgetRenownOddJobs()
{
    g_OddJobsOn = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ForgetRenownOddJobClient(client);
    }
}

void ForgetRenownOddJobClient(int client)
{
    g_OddRolled[client] = false;
    g_OddTold[client] = false;
    g_OddInHand[client] = INVALID_ENT_REFERENCE;
    for (int slot = 0; slot < RENOWN_ODD_SLOTS; slot++)
    {
        g_OddGood[client][slot] = -1;
        g_OddBad[client][slot] = -1;
        g_OddWeapon[client][slot] = INVALID_ENT_REFERENCE;
    }
}

// ---- The roll --------------------------------------------------------------------------

// Better and worse at the same thing would cancel out.
bool IsRenownOddPair(int good, int bad)
{
    return !(good == Odd_Damage && bad == Odd_Weak) && !(good == Odd_FireRate && bad == Odd_Sluggish);
}

void RollRenownOddJobs(int client)
{
    for (int slot = 0; slot < RENOWN_ODD_SLOTS; slot++)
    {
        int good = GetRandomInt(0, RENOWN_ODD_FIRST_BAD - 1);
        int bad = GetRandomInt(RENOWN_ODD_FIRST_BAD, Odd_Count - 1);
        if (!IsRenownOddPair(good, bad))
        {
            bad = Odd_Fragile;
        }
        g_OddGood[client][slot] = good;
        g_OddBad[client][slot] = bad;
    }
    g_OddRolled[client] = true;
    g_OddTold[client] = false;
}

// A wave was cleared (mvm_stats.inc): new jobs for everyone.
void OnRenownOddJobsWaveCleared()
{
    if (!g_OddJobsOn)
    {
        return;
    }
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownRobotMerc(client))
        {
            continue;
        }
        StripRenownOddJobs(client);
        RollRenownOddJobs(client);
        mercs++;
        if (IsPlayerAlive(client))
        {
            GiveRenownOddJobs(client);
        }
    }
    LogMessage("Renown Odd Jobs: new jobs for %d mercs", mercs);
}

// ---- On the weapons ----------------------------------------------------------------------

// Things without a shot or a swing do no odd job.
bool CanRenownWeaponDoOddJob(int weapon)
{
    char classname[48];
    GetEntityClassname(weapon, classname, sizeof(classname));
    return StrContains(classname, "tf_weapon_") == 0
        && !StrEqual(classname, "tf_weapon_medigun")
        && !StrEqual(classname, "tf_weapon_buff_item")
        && !StrEqual(classname, "tf_weapon_laser_pointer")
        && !StrEqual(classname, "tf_weapon_builder")
        && !StrEqual(classname, "tf_weapon_sapper")
        && !StrEqual(classname, "tf_weapon_grapplinghook")
        && !StrEqual(classname, "tf_weapon_spellbook")
        && StrContains(classname, "tf_weapon_lunchbox") != 0
        && StrContains(classname, "tf_weapon_jar") != 0;
}

// The weapon in a slot that can do a job, -1 for none.
int GetRenownOddWeapon(int client, int slot)
{
    int weapon = GetPlayerWeaponSlot(client, slot);
    return weapon > MaxClients && IsValidEntity(weapon) && CanRenownWeaponDoOddJob(weapon) ? weapon : -1;
}

// A moment after a spawn or an inventory refresh, and on the tick: a weapon he
// did not hold before gets the job of its slot.
void GiveRenownOddJobs(int client)
{
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes"))
    {
        return;
    }
    if (!g_OddRolled[client])
    {
        RollRenownOddJobs(client);
    }
    int given = 0;
    for (int slot = 0; slot < RENOWN_ODD_SLOTS; slot++)
    {
        int weapon = GetRenownOddWeapon(client, slot);
        if (weapon == -1 || EntIndexToEntRef(weapon) == g_OddWeapon[client][slot])
        {
            continue;
        }
        int good = g_OddGood[client][slot];
        int bad = g_OddBad[client][slot];
        TF2Attrib_SetByName(weapon, g_OddAttributes[good], g_CvarOddJobs[good].FloatValue);
        TF2Attrib_SetByName(weapon, g_OddAttributes[bad], g_CvarOddJobs[bad].FloatValue);
        TF2Attrib_ClearCache(weapon);
        g_OddWeapon[client][slot] = EntIndexToEntRef(weapon);
        given++;
    }
    if (given == 0)
    {
        return;
    }
    TF2Attrib_ClearCache(client);
    if (!g_OddTold[client])
    {
        g_OddTold[client] = true;
        TellRenownOddJobs(client);
        LogMessage("Renown Odd Jobs: %d weapons of a merc got a job", given);
    }
#else
    #pragma unused client
#endif
}

void StripRenownOddJobs(int client)
{
    for (int slot = 0; slot < RENOWN_ODD_SLOTS; slot++)
    {
#if defined _tf2attributes_included
        int weapon = EntRefToEntIndex(g_OddWeapon[client][slot]);
        if (weapon > MaxClients && IsValidEntity(weapon) && LibraryExists("tf2attributes"))
        {
            TF2Attrib_RemoveByName(weapon, g_OddAttributes[g_OddGood[client][slot]]);
            TF2Attrib_RemoveByName(weapon, g_OddAttributes[g_OddBad[client][slot]]);
            TF2Attrib_ClearCache(weapon);
        }
#endif
        g_OddWeapon[client][slot] = INVALID_ENT_REFERENCE;
    }
}

// ---- Shown to the merc ---------------------------------------------------------------------

// The number a merc reads: a share of one for the attributes that multiply.
int GetRenownOddNumber(int job, float value)
{
    switch (job)
    {
        case Odd_Heal, Odd_Speed, Odd_Fire:
        {
            return RoundToNearest(value);
        }
        case Odd_Slow:
        {
            return RoundToNearest(value * 100.0);
        }
    }
    return RoundToNearest(FloatAbs(value - 1.0) * 100.0);
}

void FormatRenownOddJob(int job, char[] text, int length)
{
    if (job == Odd_Fire)
    {
        strcopy(text, length, g_OddTexts[job]);
        return;
    }
    FormatEx(text, length, g_OddTexts[job], GetRenownOddNumber(job, g_CvarOddJobs[job].FloatValue));
}

void TellRenownOddJobs(int client)
{
    char places[][] = { "Primary", "Secondary", "Melee" };
    char good[96], bad[96];
    RenownChat(client, "Odd Jobs for this wave:");
    for (int slot = 0; slot < RENOWN_ODD_SLOTS; slot++)
    {
        if (EntRefToEntIndex(g_OddWeapon[client][slot]) == INVALID_ENT_REFERENCE)
        {
            continue;
        }
        FormatRenownOddJob(g_OddGood[client][slot], good, sizeof(good));
        FormatRenownOddJob(g_OddBad[client][slot], bad, sizeof(bad));
        RenownChat(client, "{value}%s{reset}: %s, but %s", places[slot], good, bad);
    }
}

// ---- The tick --------------------------------------------------------------------------------

void TickRenownOddJobs()
{
    g_OddTick++;
    bool check = g_OddTick % RENOWN_ODD_CHECK_TICKS == 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownRobotMerc(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        if (check)
        {
            GiveRenownOddJobs(client);
        }
        HintRenownOddJob(client);
    }
}

// The job of the weapon he just took out.
void HintRenownOddJob(int client)
{
    int active = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
    int held = active > MaxClients ? EntIndexToEntRef(active) : INVALID_ENT_REFERENCE;
    if (held == g_OddInHand[client])
    {
        return;
    }
    g_OddInHand[client] = held;
    for (int slot = 0; slot < RENOWN_ODD_SLOTS; slot++)
    {
        if (held == INVALID_ENT_REFERENCE || g_OddWeapon[client][slot] != held)
        {
            continue;
        }
        char good[96], bad[96];
        FormatRenownOddJob(g_OddGood[client][slot], good, sizeof(good));
        FormatRenownOddJob(g_OddBad[client][slot], bad, sizeof(bad));
        PrintHintText(client, "Odd Job: %s, but %s", good, bad);
        return;
    }
}
