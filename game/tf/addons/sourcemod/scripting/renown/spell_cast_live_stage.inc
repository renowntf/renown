#if defined _RENOWN_SPELL_CAST_LIVE_STAGE_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELL_CAST_LIVE_STAGE_INCLUDED

// The live spell casts (spell_cast_live_tests.inc): where everyone stands,
// what is watched during a cast, and how each spell is judged.
// Included from spell_cast_live_tests.inc, RENOWN_TESTS builds only.

public bool TraceRenownSpellCastWorld(int entity, int mask)
{
    return entity == 0 || entity > MaxClients;
}

bool IsRenownSpellCastLineClear(const float from[3], const float to[3])
{
    float mins[3] = { -24.0, -24.0, 0.0 };
    float maxs[3] = { 24.0, 24.0, 82.0 };
    TR_TraceHullFilter(from, to, mins, maxs, MASK_PLAYERSOLID, TraceRenownSpellCastWorld);
    if (TR_DidHit())
    {
        return false;
    }
    float below[3];
    below = to;
    below[2] -= 48.0;
    TR_TraceRayFilter(to, below, MASK_PLAYERSOLID, RayType_EndPoint, TraceRenownSpellCastWorld);
    return TR_DidHit();
}

// Open ground for C, with the robot 170 units ahead and B 70 beside it.
bool FindRenownSpellCastArena()
{
    for (int attempt = 0; attempt < 200; attempt++)
    {
        float spot[3];
        if (!FindRandomThreatSpawnOrigin(spot))
        {
            continue;
        }
        spot[2] += 10.0;
        float above[3];
        above = spot;
        above[2] += 400.0;
        TR_TraceRayFilter(spot, above, MASK_PLAYERSOLID, RayType_EndPoint, TraceRenownSpellCastWorld);
        if (TR_DidHit())
        {
            continue;
        }
        float angles[3];
        angles[1] = float(GetRandomInt(0, 7)) * 45.0;
        float ahead[3], side[3];
        GetAngleVectors(angles, ahead, side, NULL_VECTOR);
        for (int axis = 0; axis < 3; axis++)
        {
            g_RenownSpellCastSpotC[axis] = spot[axis];
            g_RenownSpellCastSpotRobot[axis] = spot[axis] + ahead[axis] * 170.0;
            g_RenownSpellCastSpotB[axis] = g_RenownSpellCastSpotRobot[axis] + side[axis] * 70.0;
        }
        if (IsRenownSpellCastLineClear(g_RenownSpellCastSpotC, g_RenownSpellCastSpotRobot)
            && IsRenownSpellCastLineClear(g_RenownSpellCastSpotRobot, g_RenownSpellCastSpotB))
        {
            g_RenownSpellCastAngles[0] = 5.0;
            g_RenownSpellCastAngles[1] = angles[1];
            g_RenownSpellCastAngles[2] = 0.0;
            return true;
        }
    }
    return false;
}

void PlaceRenownSpellCast(int client, const float spot[3])
{
    float still[3];
    TeleportEntity(client, spot, g_RenownSpellCastAngles, still);
}

// Everyone back in place and healthy, the spell in C's book as a found one.
void ReadyRenownSpellCast(int c, int b, int robot, int spell)
{
    PlaceRenownSpellCast(c, g_RenownSpellCastSpotC);
    PlaceRenownSpellCast(b, g_RenownSpellCastSpotB);
    PlaceRenownSpellCast(robot, g_RenownSpellCastSpotRobot);
    SetEntityHealth(c, RENOWN_SPELL_CAST_MERC_HEALTH);
    SetEntityHealth(b, RENOWN_SPELL_CAST_MERC_HEALTH);
    SetEntityHealth(robot, RENOWN_SPELL_CAST_ROBOT_HEALTH);
    if (spell != -1)
    {
        g_RenownSpellSource[c] = SpellSource_Drop;
        g_RenownSpellHeld[c] = spell;
        LoadRenownSpellBook(c, g_RenownSpellBookIndex[spell], 1);
    }
    g_RenownSpellCastLowC = RENOWN_SPELL_CAST_MERC_HEALTH;
    g_RenownSpellCastLowB = RENOWN_SPELL_CAST_MERC_HEALTH;
    g_RenownSpellCastLowRobot = RENOWN_SPELL_CAST_ROBOT_HEALTH;
    g_RenownSpellCastHealed = false;
    g_RenownSpellCastHidden = false;
    g_RenownSpellCastSkeletons = 0;
    g_RenownSpellCastWrongSkeletons = 0;
}

int MinRenownSpellCast(int low, int client)
{
    int health = IsPlayerAlive(client) ? GetClientHealth(client) : 0;
    return health < low ? health : low;
}

void SampleRenownSpellCast(int c, int b, int robot)
{
    g_RenownSpellCastLowC = MinRenownSpellCast(g_RenownSpellCastLowC, c);
    g_RenownSpellCastLowB = MinRenownSpellCast(g_RenownSpellCastLowB, b);
    g_RenownSpellCastLowRobot = MinRenownSpellCast(g_RenownSpellCastLowRobot, robot);
    g_RenownSpellCastHealed = g_RenownSpellCastHealed || TF2_IsPlayerInCondition(c, view_as<TFCond>(73));
    g_RenownSpellCastHidden = g_RenownSpellCastHidden || TF2_IsPlayerInCondition(c, view_as<TFCond>(64)) || TF2_IsPlayerInCondition(c, view_as<TFCond>(66));
    int skeletons = 0;
    int skeleton = -1;
    while ((skeleton = FindEntityByClassname(skeleton, "tf_zombie")) != -1)
    {
        skeletons++;
        if (GetEntProp(skeleton, Prop_Send, "m_iTeamNum") != GetClientTeam(c))
        {
            g_RenownSpellCastWrongSkeletons++;
        }
    }
    if (skeletons > g_RenownSpellCastSkeletons)
    {
        g_RenownSpellCastSkeletons = skeletons;
    }
}

// The action key, as a player's client sends it: the book comes out, casts
// and goes away again.
void PressRenownSpellCast(bool press)
{
    if (press == g_RenownSpellCastPress)
    {
        return;
    }
    g_RenownSpellCastPress = press;
    int c = GetClientOfUserId(g_RenownSpellCastMerc);
    if (c > 0)
    {
        FakeClientCommand(c, press ? "+use_action_slot_item_server" : "-use_action_slot_item_server");
    }
}

// How many charges C's book holds (-1 without a book).
int GetRenownSpellCastCharges(int c)
{
    int book = FindRenownSpellBook(c);
    return book == -1 ? -1 : GetEntProp(book, Prop_Send, "m_iSpellCharges");
}

void NoteRenownSpellCast(const char[] label, const char[] check, bool passed)
{
    char line[128];
    FormatEx(line, sizeof(line), "%s: %s", label, check);
    NoteRenownSpellLive(line, passed);
}

void JudgeRenownSpellCast(int c)
{
    int spell = g_RenownSpellCastSpell;
    char label[32];
    strcopy(label, sizeof(label), g_RenownSpellLabels[spell]);
    PrintToServer("%s spells live: %s: lowest health C %d, B %d, robot %d; skeletons %d", RENOWN_TEST_TAG, label, g_RenownSpellCastLowC, g_RenownSpellCastLowB, g_RenownSpellCastLowRobot, g_RenownSpellCastSkeletons);
    NoteRenownSpellCast(label, "never hurts its caster", g_RenownSpellCastLowC >= RENOWN_SPELL_CAST_MERC_HEALTH);
    NoteRenownSpellCast(label, "never hurts the merc beside the robot", g_RenownSpellCastLowB >= RENOWN_SPELL_CAST_MERC_HEALTH);
    switch (g_RenownSpellBookIndex[spell])
    {
        case 2:
        {
            NoteRenownSpellCast(label, "heals its caster", g_RenownSpellCastHealed);
        }
        case 5:
        {
            NoteRenownSpellCast(label, "hides its caster", g_RenownSpellCastHidden);
        }
        case 6:
        {
            float origin[3];
            GetClientAbsOrigin(c, origin);
            NoteRenownSpellCast(label, "moves its caster", GetVectorDistance(origin, g_RenownSpellCastSpotC) > 60.0);
        }
        case 11:
        {
            NoteRenownSpellCast(label, "raises skeletons", g_RenownSpellCastSkeletons > 0);
            NoteRenownSpellCast(label, "on the caster's own team", g_RenownSpellCastSkeletons > 0 && g_RenownSpellCastWrongSkeletons == 0);
        }
        default:
        {
            NoteRenownSpellCast(label, "hurts the robot", g_RenownSpellCastLowRobot < RENOWN_SPELL_CAST_ROBOT_HEALTH);
        }
    }
    NoteRenownSpellCast(label, "the book is the merc's own again", g_RenownSpellSource[c] == SpellSource_Equipped && g_RenownSpellHeld[c] == -1);
    int skeleton = -1;
    while ((skeleton = FindEntityByClassname(skeleton, "tf_zombie")) != -1)
    {
        RemoveEntity(skeleton);
    }
}

// What C holds and what its book says, for a cast that never left the book.
void PrintRenownSpellCastBook(int c, const char[] label)
{
    int book = FindRenownSpellBook(c);
    int active = GetEntPropEnt(c, Prop_Send, "m_hActiveWeapon");
    char held[64];
    if (active == -1 || !GetEntityClassname(active, held, sizeof(held)))
    {
        strcopy(held, sizeof(held), "nothing");
    }
    float now = GetGameTime();
    float next = book == -1 ? 0.0 : GetEntPropFloat(book, Prop_Send, "m_flNextPrimaryAttack") - now;
    float spell = book != -1 && HasEntProp(book, Prop_Send, "m_flTimeNextSpell") ? GetEntPropFloat(book, Prop_Send, "m_flTimeNextSpell") - now : 0.0;
    int fired = book != -1 && HasEntProp(book, Prop_Send, "m_bFiredAttack") ? GetEntProp(book, Prop_Send, "m_bFiredAttack") : -1;
    PrintToServer("%s spells live: %s: C holds %s (the book: %s), spell %d, charges %d, next attack %.1f s, next spell %.1f s, fired %d", RENOWN_TEST_TAG, label, held, active == book ? "yes" : "no",
        book == -1 ? -1 : GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex"), GetRenownSpellCastCharges(c), next, spell, fired);
}

// Who hurts C or B during the casts: the stand-ins never shoot.
public void OnRenownSpellCastHurt(Event event, const char[] name, bool dontBroadcast)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    if (g_RenownSpellCastMerc == 0 || g_RenownSpellCastHurtLines >= 24 || victim < 1
        || (victim != GetClientOfUserId(g_RenownSpellCastMerc) && victim != GetClientOfUserId(g_RenownSpellLiveB)))
    {
        return;
    }
    g_RenownSpellCastHurtLines++;
    int attacker = GetClientOfUserId(event.GetInt("attacker"));
    char who[MAX_NAME_LENGTH], what[64];
    strcopy(who, sizeof(who), "the world");
    if (attacker > 0)
    {
        GetClientName(attacker, who, sizeof(who));
    }
    int inflictor = attacker > 0 ? GetEntPropEnt(attacker, Prop_Send, "m_hActiveWeapon") : -1;
    if (inflictor == -1 || !GetEntityClassname(inflictor, what, sizeof(what)))
    {
        strcopy(what, sizeof(what), "-");
    }
    PrintToServer("%s spells live: %s lost %d health to %s (holding %s, weapon id %d, custom %d)", RENOWN_TEST_TAG, victim == GetClientOfUserId(g_RenownSpellLiveB) ? "B" : "C",
        event.GetInt("damageamount"), who, what, event.GetInt("weaponid"), event.GetInt("custom"));
}

