#if defined _RENOWN_RADAR_HEALTH_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_HEALTH_INCLUDED

// The health of the mercs and robots on the live radar (radar.inc), for the
// website's markers: a click on one shows its health. Included from
// radar.inc. Read only, from the game's own scoreboard numbers.

// A merc's or robot's health counts as changed after one of this many parts
// of its most health (a fiftieth is 2%).
#define RENOWN_RADAR_HEALTH_PARTS 50
// The most health one report states (the API takes as much).
#define RENOWN_RADAR_HEALTH_MOST 10000000

// The health the last report stated for each slot.
int g_RadarSentHealth[MAXPLAYERS + 1];

// ---------------------------------------------------------------- rules
// Pure, so the test build checks them (radar_tests.inc).

// The health a report states: none for the dead, never below zero and never
// more than the API takes.
int RenownRadarHealth(int health, bool alive)
{
    if (!alive || health <= 0)
    {
        return 0;
    }
    return health > RENOWN_RADAR_HEALTH_MOST ? RENOWN_RADAR_HEALTH_MOST : health;
}

// Whether a health changed enough for a report: 2% of the most, or to or
// from full or none, so the site never shows a full bar on a hurt merc.
bool HasRenownRadarHealthChanged(int sentHealth, int health, int maxHealth)
{
    if (sentHealth == health)
    {
        return false;
    }
    if (health <= 0 || sentHealth <= 0 || health == maxHealth || sentHealth == maxHealth)
    {
        return true;
    }
    int step = health > sentHealth ? health - sentHealth : sentHealth - health;
    return step >= maxHealth / RENOWN_RADAR_HEALTH_PARTS;
}

// ---------------------------------------------------------------- reading

// The most health a merc or robot has, with what its items, its popfile and
// its tier add, as the game's scoreboard counts it. 0: the game does not say.
int GetRenownRadarMaxHealth(int client)
{
    int maxHealth = 0;
    int resource = GetPlayerResourceEntity();
    if (resource > MaxClients && IsValidEntity(resource) && HasEntProp(resource, Prop_Send, "m_iMaxHealth"))
    {
        maxHealth = GetEntProp(resource, Prop_Send, "m_iMaxHealth", _, client);
    }
    if (maxHealth <= 0 && HasEntProp(client, Prop_Data, "m_iMaxHealth"))
    {
        maxHealth = GetEntProp(client, Prop_Data, "m_iMaxHealth");
    }
    if (maxHealth <= 0)
    {
        return 0;
    }
    return maxHealth > RENOWN_RADAR_HEALTH_MOST ? RENOWN_RADAR_HEALTH_MOST : maxHealth;
}

// The health a report would state for a merc or robot now.
int GetRenownRadarHealth(int client)
{
    return RenownRadarHealth(GetClientHealth(client), IsPlayerAlive(client));
}
