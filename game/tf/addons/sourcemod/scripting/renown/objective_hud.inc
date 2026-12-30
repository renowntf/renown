#if defined _OBJECTIVE_HUD_INCLUDED
    #endinput
#endif
#define _OBJECTIVE_HUD_INCLUDED

// Objective health on the HUD (#189): one bar, seen by every player wherever
// they stand, for what the squad must protect or destroy. It is TF2's own
// boss and Tank bar (the monster_resource entity), so it looks and sits like
// it. While health is low on something to protect, the bar flashes and
// everyone hears and reads one warning.
//
// TF2's bosses keep their bar: while a Tank, a Halloween boss or a robot
// with a boss bar is up, the game draws it and this file waits.
//
// It keeps no state of its game mode and needs only SourceMod and sdktools,
// so other plugins (titan, titantf/titan#865) can include it as is:
//   InitObjectiveHealth()                 once, from OnPluginStart
//   ObjectiveHealthMapStart()             from OnMapStart
//   int  RegisterObjectiveHealth(name, kind, maxHealth, entity = -1)
//                                         an id (0 when all slots are taken)
//   void SetObjectiveHealth(id, health, maxHealth = 0)
//   void ClearObjectiveHealth(id)         and ClearAllObjectiveHealth()
//   bool GetObjectiveHealth(id, &health, &maxHealth)
//   int  GetObjectiveHealthBarByte()      what the bar shows, 0 to 255
// With an entity the bar reads its health itself (m_iHealth, m_iMaxHealth)
// until the entity is gone, then shows it at 0. Without one, the owner sets
// the health whenever it changes.
// Before the include a plugin may define OBJECTIVE_HEALTH_CHAT (a function
// like PrintToChatAll), OBJECTIVE_HEALTH_WARN_TEXT (its format: the name,
// then the percent), OBJECTIVE_HEALTH_CVAR_PREFIX and
// OBJECTIVE_HEALTH_COMMAND.

#if !defined OBJECTIVE_HEALTH_CHAT
    #define OBJECTIVE_HEALTH_CHAT PrintToChatAll
#endif
#if !defined OBJECTIVE_HEALTH_WARN_TEXT
    #define OBJECTIVE_HEALTH_WARN_TEXT "%s is in trouble: %d%% health left"
#endif
#if !defined OBJECTIVE_HEALTH_CVAR_PREFIX
    #define OBJECTIVE_HEALTH_CVAR_PREFIX ""
#endif
#if !defined OBJECTIVE_HEALTH_COMMAND
    #define OBJECTIVE_HEALTH_COMMAND "sm_objective_health"
#endif

#define OBJECTIVE_HEALTH_MAX 4
#define OBJECTIVE_HEALTH_NAME 64
#define OBJECTIVE_HEALTH_TICK 0.2
// TF2's bar: 255 is full; 0 hides it.
#define OBJECTIVE_HEALTH_BAR_FULL 255
#define OBJECTIVE_HEALTH_SOUND "ui/notification_alert.wav"
// The warning comes again once health has been this far above the line.
#define OBJECTIVE_HEALTH_REARM 0.1
// And never sooner than this many seconds after the last one: health that
// dips and heals around the line would warn every few seconds.
#define OBJECTIVE_HEALTH_WARN_GAP 20.0
// TF2's m_iBossState: 1 draws the bar in its other colour.
#define OBJECTIVE_HEALTH_STATE_NORMAL 0
#define OBJECTIVE_HEALTH_STATE_ALERT 1

enum ObjectiveHealthKind
{
    // The squad keeps it alive (a Courier, a Civilian): warns when low.
    ObjectiveHealth_Protect,
    // The squad brings it down (a robot stronghold, a reactor).
    ObjectiveHealth_Destroy,
};

ConVar g_CvarObjectiveHealth;
ConVar g_CvarObjectiveHealthWarn;
Handle g_ObjectiveHealthTimer;
int g_ObjectiveHealthNextId;
int g_ObjectiveHealthId[OBJECTIVE_HEALTH_MAX];
char g_ObjectiveHealthName[OBJECTIVE_HEALTH_MAX][OBJECTIVE_HEALTH_NAME];
ObjectiveHealthKind g_ObjectiveHealthKind[OBJECTIVE_HEALTH_MAX];
int g_ObjectiveHealthNow[OBJECTIVE_HEALTH_MAX];
int g_ObjectiveHealthTop[OBJECTIVE_HEALTH_MAX];
int g_ObjectiveHealthEntity[OBJECTIVE_HEALTH_MAX];
bool g_ObjectiveHealthWarned[OBJECTIVE_HEALTH_MAX];
float g_ObjectiveHealthWarnAt[OBJECTIVE_HEALTH_MAX];
// What this file last put on TF2's bar, 0 when it is not drawing.
int g_ObjectiveHealthBar;
bool g_ObjectiveHealthFlash;

void InitObjectiveHealth()
{
    char name[64];
    FormatEx(name, sizeof(name), "%sobjective_hud", OBJECTIVE_HEALTH_CVAR_PREFIX);
    g_CvarObjectiveHealth = CreateConVar(name, "1", "Objective health on TF2's boss bar for every player: 1 on, 0 off", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    FormatEx(name, sizeof(name), "%sobjective_hud_warn", OBJECTIVE_HEALTH_CVAR_PREFIX);
    g_CvarObjectiveHealthWarn = CreateConVar(name, "0.3", "Objective health: share of full health at which something to protect warns everyone (0 never)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    RegAdminCmd(OBJECTIVE_HEALTH_COMMAND, Command_ObjectiveHealth, ADMFLAG_GENERIC, "Lists the objectives on the health bar and what the bar shows");
}

// The map change took the objectives' entities and the timer.
void ObjectiveHealthMapStart()
{
    PrecacheSound(OBJECTIVE_HEALTH_SOUND, true);
    g_ObjectiveHealthTimer = null;
    g_ObjectiveHealthBar = 0;
    for (int slot = 0; slot < OBJECTIVE_HEALTH_MAX; slot++)
    {
        g_ObjectiveHealthId[slot] = 0;
    }
}

int RegisterObjectiveHealth(const char[] name, ObjectiveHealthKind kind, int maxHealth, int entity = -1)
{
    for (int slot = 0; slot < OBJECTIVE_HEALTH_MAX; slot++)
    {
        if (g_ObjectiveHealthId[slot] != 0)
        {
            continue;
        }
        // Ids are never reused, so a stale id cannot touch a newer objective.
        g_ObjectiveHealthNextId++;
        int id = g_ObjectiveHealthNextId * OBJECTIVE_HEALTH_MAX + slot;
        g_ObjectiveHealthId[slot] = id;
        strcopy(g_ObjectiveHealthName[slot], OBJECTIVE_HEALTH_NAME, name);
        g_ObjectiveHealthKind[slot] = kind;
        g_ObjectiveHealthTop[slot] = maxHealth > 0 ? maxHealth : 1;
        g_ObjectiveHealthNow[slot] = g_ObjectiveHealthTop[slot];
        g_ObjectiveHealthEntity[slot] = entity > 0 && IsValidEntity(entity) ? EntIndexToEntRef(entity) : INVALID_ENT_REFERENCE;
        g_ObjectiveHealthWarned[slot] = false;
        g_ObjectiveHealthWarnAt[slot] = 0.0;
        ReadObjectiveHealthEntity(slot);
        LogMessage("Objective health: %s is on the bar (%s, %d of %d)", name, kind == ObjectiveHealth_Protect ? "protect" : "destroy", g_ObjectiveHealthNow[slot], g_ObjectiveHealthTop[slot]);
        if (g_ObjectiveHealthTimer == null)
        {
            g_ObjectiveHealthTimer = CreateTimer(OBJECTIVE_HEALTH_TICK, Timer_ObjectiveHealth, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
        }
        DrawObjectiveHealth();
        return id;
    }
    LogError("Objective health: no free slot for %s (%d in use)", name, OBJECTIVE_HEALTH_MAX);
    return 0;
}

int FindObjectiveHealthSlot(int id)
{
    if (id <= 0)
    {
        return -1;
    }
    int slot = id % OBJECTIVE_HEALTH_MAX;
    return g_ObjectiveHealthId[slot] == id ? slot : -1;
}

// maxHealth 0 keeps the full health it had.
void SetObjectiveHealth(int id, int health, int maxHealth = 0)
{
    int slot = FindObjectiveHealthSlot(id);
    if (slot == -1)
    {
        return;
    }
    if (maxHealth > 0)
    {
        g_ObjectiveHealthTop[slot] = maxHealth;
    }
    g_ObjectiveHealthNow[slot] = health < 0 ? 0 : health;
}

stock bool GetObjectiveHealth(int id, int &health, int &maxHealth)
{
    int slot = FindObjectiveHealthSlot(id);
    if (slot == -1)
    {
        return false;
    }
    health = g_ObjectiveHealthNow[slot];
    maxHealth = g_ObjectiveHealthTop[slot];
    return true;
}

void ClearObjectiveHealth(int id)
{
    int slot = FindObjectiveHealthSlot(id);
    if (slot == -1)
    {
        return;
    }
    LogMessage("Objective health: %s is off the bar at %d of %d", g_ObjectiveHealthName[slot], g_ObjectiveHealthNow[slot], g_ObjectiveHealthTop[slot]);
    g_ObjectiveHealthId[slot] = 0;
    DrawObjectiveHealth();
}

stock void ClearAllObjectiveHealth()
{
    for (int slot = 0; slot < OBJECTIVE_HEALTH_MAX; slot++)
    {
        if (g_ObjectiveHealthId[slot] != 0)
        {
            ClearObjectiveHealth(g_ObjectiveHealthId[slot]);
        }
    }
}

stock int GetObjectiveHealthBarByte()
{
    return g_ObjectiveHealthBar;
}

// ---- Rules (no game state: tests call these) ---------------------------------------

// TF2's bar for health of full: 1 to 255. An objective at 0 keeps a sliver
// of bar, so it stays on screen until its owner clears it.
int ObjectiveHealthBarByte(int health, int maxHealth)
{
    if (maxHealth <= 0)
    {
        return 0;
    }
    int bar = RoundToCeil(float(health) * float(OBJECTIVE_HEALTH_BAR_FULL) / float(maxHealth));
    if (bar < 1)
    {
        return 1;
    }
    return bar > OBJECTIVE_HEALTH_BAR_FULL ? OBJECTIVE_HEALTH_BAR_FULL : bar;
}

// Which objective has the bar: the thing to protect with the least health
// left, else the thing to destroy with the least. -1 for none.
int PickObjectiveHealthFocus(const bool[] used, const ObjectiveHealthKind[] kinds, const float[] shares, int count)
{
    int best = -1;
    for (int index = 0; index < count; index++)
    {
        if (!used[index])
        {
            continue;
        }
        if (best == -1)
        {
            best = index;
            continue;
        }
        bool protect = kinds[index] == ObjectiveHealth_Protect;
        bool bestProtect = kinds[best] == ObjectiveHealth_Protect;
        if ((protect && !bestProtect) || (protect == bestProtect && shares[index] < shares[best]))
        {
            best = index;
        }
    }
    return best;
}

// 1 when health just fell to the warning line (warn now), -1 when it is back
// well above it (warn again next time), 0 otherwise.
int StepObjectiveHealthWarning(bool warned, float share, float line)
{
    if (line <= 0.0)
    {
        return 0;
    }
    if (!warned && share <= line)
    {
        return 1;
    }
    if (warned && share > line + OBJECTIVE_HEALTH_REARM)
    {
        return -1;
    }
    return 0;
}

// ---- The bar ------------------------------------------------------------------------

float GetObjectiveHealthShare(int slot)
{
    int top = g_ObjectiveHealthTop[slot];
    return top > 0 ? float(g_ObjectiveHealthNow[slot]) / float(top) : 0.0;
}

void ReadObjectiveHealthEntity(int slot)
{
    if (g_ObjectiveHealthEntity[slot] == INVALID_ENT_REFERENCE)
    {
        return;
    }
    int entity = EntRefToEntIndex(g_ObjectiveHealthEntity[slot]);
    if (entity == INVALID_ENT_REFERENCE)
    {
        g_ObjectiveHealthNow[slot] = 0;
        return;
    }
    if (HasEntProp(entity, Prop_Data, "m_iMaxHealth"))
    {
        int top = GetEntProp(entity, Prop_Data, "m_iMaxHealth");
        if (top > 0)
        {
            g_ObjectiveHealthTop[slot] = top;
        }
    }
    if (HasEntProp(entity, Prop_Data, "m_iHealth"))
    {
        int health = GetEntProp(entity, Prop_Data, "m_iHealth");
        g_ObjectiveHealthNow[slot] = health < 0 ? 0 : health;
    }
}

public Action Timer_ObjectiveHealth(Handle timer)
{
    if (timer != g_ObjectiveHealthTimer)
    {
        return Plugin_Stop;
    }
    bool any = false;
    float line = g_CvarObjectiveHealthWarn != null ? g_CvarObjectiveHealthWarn.FloatValue : 0.0;
    for (int slot = 0; slot < OBJECTIVE_HEALTH_MAX; slot++)
    {
        if (g_ObjectiveHealthId[slot] == 0)
        {
            continue;
        }
        any = true;
        ReadObjectiveHealthEntity(slot);
        if (g_ObjectiveHealthKind[slot] != ObjectiveHealth_Protect)
        {
            continue;
        }
        int step = StepObjectiveHealthWarning(g_ObjectiveHealthWarned[slot], GetObjectiveHealthShare(slot), line);
        if (step == 1)
        {
            g_ObjectiveHealthWarned[slot] = true;
            if (GetGameTime() >= g_ObjectiveHealthWarnAt[slot])
            {
                g_ObjectiveHealthWarnAt[slot] = GetGameTime() + OBJECTIVE_HEALTH_WARN_GAP;
                WarnObjectiveHealth(slot);
            }
        }
        else if (step == -1)
        {
            g_ObjectiveHealthWarned[slot] = false;
        }
    }
    g_ObjectiveHealthFlash = !g_ObjectiveHealthFlash;
    DrawObjectiveHealth();
    if (!any)
    {
        g_ObjectiveHealthTimer = null;
        return Plugin_Stop;
    }
    return Plugin_Continue;
}

void WarnObjectiveHealth(int slot)
{
    int percent = RoundToFloor(GetObjectiveHealthShare(slot) * 100.0);
    LogMessage("Objective health: %s is low, %d of %d (%d%%)", g_ObjectiveHealthName[slot], g_ObjectiveHealthNow[slot], g_ObjectiveHealthTop[slot], percent);
    if (g_CvarObjectiveHealth != null && !g_CvarObjectiveHealth.BoolValue)
    {
        return;
    }
    OBJECTIVE_HEALTH_CHAT(OBJECTIVE_HEALTH_WARN_TEXT, g_ObjectiveHealthName[slot], percent);
    EmitSoundToAll(OBJECTIVE_HEALTH_SOUND);
}

// A Tank or a Halloween boss: it writes its own health to monster_resource.
bool IsTF2BossEntityUp()
{
    static const char bosses[][] = { "tank_boss", "headless_hatman", "eyeball_boss", "merasmus" };
    for (int index = 0; index < sizeof(bosses); index++)
    {
        if (FindEntityByClassname(-1, bosses[index]) != -1)
        {
            return true;
        }
    }
    return false;
}

// One of those or a robot with a boss bar: TF2 draws its own.
bool IsTF2BossOnBar()
{
    if (IsTF2BossEntityUp())
    {
        return true;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsPlayerAlive(client) && HasEntProp(client, Prop_Send, "m_bUseBossHealthBar") && GetEntProp(client, Prop_Send, "m_bUseBossHealthBar") != 0)
        {
            return true;
        }
    }
    return false;
}

int FindObjectiveHealthResource()
{
    int resource = FindEntityByClassname(-1, "monster_resource");
    if (resource == -1)
    {
        resource = CreateEntityByName("monster_resource");
        if (resource != -1)
        {
            DispatchSpawn(resource);
        }
    }
    return resource;
}

// Puts the focus objective on TF2's bar, or takes the bar down when none is
// left. A boss keeps the bar while it is up.
void DrawObjectiveHealth()
{
    bool used[OBJECTIVE_HEALTH_MAX];
    ObjectiveHealthKind kinds[OBJECTIVE_HEALTH_MAX];
    float shares[OBJECTIVE_HEALTH_MAX];
    for (int slot = 0; slot < OBJECTIVE_HEALTH_MAX; slot++)
    {
        used[slot] = g_ObjectiveHealthId[slot] != 0;
        kinds[slot] = g_ObjectiveHealthKind[slot];
        shares[slot] = used[slot] ? GetObjectiveHealthShare(slot) : 1.0;
    }
    int focus = PickObjectiveHealthFocus(used, kinds, shares, OBJECTIVE_HEALTH_MAX);
    bool on = focus != -1 && (g_CvarObjectiveHealth == null || g_CvarObjectiveHealth.BoolValue);
    if (IsTF2BossOnBar())
    {
        // The boss takes the bar over in its own colour, not in the warning
        // colour a low objective may have left on it.
        int taken = g_ObjectiveHealthBar != 0 ? FindObjectiveHealthResource() : -1;
        if (taken != -1)
        {
            SetEntProp(taken, Prop_Send, "m_iBossState", OBJECTIVE_HEALTH_STATE_NORMAL);
            // A robot's bar comes from the robot, so nobody would write over
            // the objective's last health and it would stay up for good.
            if (!IsTF2BossEntityUp())
            {
                SetEntProp(taken, Prop_Send, "m_iBossHealthPercentageByte", 0);
            }
        }
        g_ObjectiveHealthBar = 0;
        return;
    }
    if (!on && g_ObjectiveHealthBar == 0)
    {
        return;
    }
    int resource = FindObjectiveHealthResource();
    if (resource == -1)
    {
        return;
    }
    int bar = on ? ObjectiveHealthBarByte(g_ObjectiveHealthNow[focus], g_ObjectiveHealthTop[focus]) : 0;
    bool alert = on && g_ObjectiveHealthWarned[focus] && g_ObjectiveHealthFlash;
    SetEntProp(resource, Prop_Send, "m_iBossHealthPercentageByte", bar);
    SetEntProp(resource, Prop_Send, "m_iBossState", alert ? OBJECTIVE_HEALTH_STATE_ALERT : OBJECTIVE_HEALTH_STATE_NORMAL);
    g_ObjectiveHealthBar = bar;
}

public Action Command_ObjectiveHealth(int client, int args)
{
    int shown = 0;
    for (int slot = 0; slot < OBJECTIVE_HEALTH_MAX; slot++)
    {
        if (g_ObjectiveHealthId[slot] == 0)
        {
            continue;
        }
        shown++;
        ReplyToCommand(client, "%s: %s, %d of %d%s", g_ObjectiveHealthName[slot], g_ObjectiveHealthKind[slot] == ObjectiveHealth_Protect ? "protect" : "destroy", g_ObjectiveHealthNow[slot], g_ObjectiveHealthTop[slot], g_ObjectiveHealthWarned[slot] ? ", low" : "");
    }
    ReplyToCommand(client, "%d objective%s, bar %d of %d%s", shown, shown == 1 ? "" : "s", g_ObjectiveHealthBar, OBJECTIVE_HEALTH_BAR_FULL, IsTF2BossOnBar() ? " (a boss has the bar)" : "");
    return Plugin_Handled;
}
