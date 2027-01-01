#if defined _RENOWN_SQ_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_RULES_INCLUDED

// The side quests' rules, with no game state: the unit tests
// (sidequest_tests.inc) and a port check them alone.

#define SQ_KIND_NONE -1
#define SQ_KIND_ESCORT 0
#define SQ_KIND_PROTECT 1
#define SQ_KIND_DEFEND 2
#define SQ_KIND_DESTROY 3
#define SQ_KIND_CAPTURE 4
#define SQ_KIND_EXTRACT 5
// From here on the kinds of renowntf/renown#281 (sidequest/more.inc).
#define SQ_KIND_DEFUSE 6
#define SQ_KIND_NEST 7
#define SQ_KIND_TANK 8
#define SQ_KIND_SNIPER 9
#define SQ_KIND_MEDIC 10
#define SQ_KIND_SUPPLY 11
#define SQ_KIND_GOLD 12
#define SQ_KIND_LINE 13
#define SQ_KIND_GIANT 14
#define SQ_KIND_MAGNET 15
#define SQ_KIND_BUSTER 16
#define SQ_KIND_CRITS 17
#define SQ_KIND_NOSHOP 18
#define SQ_KIND_LASTSTAND 19
#define SQ_KIND_COUNT 20

// The first kind of sidequest/more.inc.
#define SQ_KIND_MORE SQ_KIND_DEFUSE
// Room for renown_sidequest_kinds with every id in it.
#define SQ_KIND_LIST_LENGTH 320
// The largest squad the goals in robots grow for (SqRobotGoal).
#define SQ_ROBOT_GOAL_SQUAD 10

char g_SqKindIds[SQ_KIND_COUNT][] = {
    "escort", "protect", "defend", "destroy", "capture", "extract",
    "defuse", "nest", "tank", "sniper", "medic", "supply", "gold",
    "line", "giant", "magnet", "buster", "crits", "noshop", "laststand"
};
char g_SqKindTitles[SQ_KIND_COUNT][] = {
    "ESCORT THE COURIER", "PROTECT THE ENGINEERS", "DEFEND THE SPOT", "DESTROY ROBOTS", "CAPTURE AND HOLD", "REACH EXTRACTION",
    "DEFUSE THE BOMB", "ENGINEER NEST", "ROGUE TANK", "SNIPER NEST", "REVIVE THE MEDIC", "SUPPLY RUN", "GOLD RUSH",
    "HOLD THE LINE", "GIANT HUNT", "MONEY MAGNET", "SENTRY BUSTER", "CRIT WINDOW", "NO UPGRADES", "LAST STAND"
};

// Robot classes by TFClassType, for "Destroy 1 Heavy" and "Destroy 6 Heavies".
char g_SqClassNames[10][] = { "Robot", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer" };
char g_SqClassPlurals[10][] = { "Robots", "Scouts", "Snipers", "Soldiers", "Demomen", "Medics", "Heavies", "Pyros", "Spies", "Engineers" };

int SqKindFromId(const char[] id)
{
    for (int kind = 0; kind < SQ_KIND_COUNT; kind++)
    {
        if (StrEqual(id, g_SqKindIds[kind], false))
        {
            return kind;
        }
    }
    return SQ_KIND_NONE;
}

// "escort,defend" to one bit a kind. Unknown names are left out.
int SqParseKinds(const char[] list)
{
    char parts[SQ_KIND_COUNT + 2][16];
    int count = ExplodeString(list, ",", parts, sizeof(parts), sizeof(parts[]));
    int bits = 0;
    for (int index = 0; index < count; index++)
    {
        TrimString(parts[index]);
        int kind = SqKindFromId(parts[index]);
        if (kind != SQ_KIND_NONE)
        {
            bits |= 1 << kind;
        }
    }
    return bits;
}

// One of the kinds in feasible (one bit a kind), never last: the same kind
// never runs twice in a row. roll picks among them. SQ_KIND_NONE when none.
int SqPickKind(int feasible, int last, int roll)
{
    int choices[SQ_KIND_COUNT];
    int count = 0;
    for (int kind = 0; kind < SQ_KIND_COUNT; kind++)
    {
        if ((feasible & (1 << kind)) != 0 && kind != last)
        {
            choices[count++] = kind;
        }
    }
    if (count == 0)
    {
        return SQ_KIND_NONE;
    }
    return choices[(roll < 0 ? -roll : roll) % count];
}

// base, and perMerc more for every merc past the first, at least one.
int SqScaledCount(int base, int perMerc, int squad)
{
    int count = base + perMerc * (squad > 1 ? squad - 1 : 0);
    return count < 1 ? 1 : count;
}

// Robots to destroy for the squad. No more than a squad of ten gets: TF2 keeps
// at most 22 robots alive, and more mercs do not make them come faster (#1217).
int SqRobotGoal(int base, int perMerc, int squad)
{
    return SqScaledCount(base, perMerc, squad > SQ_ROBOT_GOAL_SQUAD ? SQ_ROBOT_GOAL_SQUAD : squad);
}

// An Engineer's health for the squad: SqScaledCount, at most most (0: no cap).
int SqEngineerHealth(int base, int perMerc, int squad, int most)
{
    int health = SqScaledCount(base, perMerc, squad);
    return most > 0 && health > most ? most : health;
}

// A spot for an Engineer or a zone: far enough from the robots' spawn and
// from the spots already taken. A distance below 0 means nothing to keep
// away from.
bool SqSpotFits(float fromRobots, float fromOthers, float minRobots, float minOthers)
{
    return (fromRobots < 0.0 || fromRobots >= minRobots) && (fromOthers < 0.0 || fromOthers >= minOthers);
}

// Capture and hold: the hold grows while mercs stand in the zone alone,
// stays while robots contest it, and slips back at half speed when empty.
float SqCaptureStep(float held, int mercs, int robots, float elapsed)
{
    if (mercs > 0 && robots == 0)
    {
        return held + elapsed;
    }
    if (mercs == 0 && robots == 0)
    {
        held -= elapsed * 0.5;
    }
    return held < 0.0 ? 0.0 : held;
}

// Defend: the spot (100 to 0) drops for every robot standing in it while no
// merc does. At 0 the robots took it.
float SqDefendStep(float spot, int mercs, int robots, float drainPerRobot, float elapsed)
{
    if (mercs == 0 && robots > 0)
    {
        spot -= drainPerRobot * float(robots) * elapsed;
    }
    return spot < 0.0 ? 0.0 : spot;
}

// Extraction: every living merc stands in the zone at once.
bool SqSquadExtracted(int inside, int alive)
{
    return alive > 0 && inside >= alive;
}

// The class with the most robots alive, 0 when none is.
int SqMostCommonClass(const int counts[10])
{
    int best = 0;
    for (int cls = 1; cls < 10; cls++)
    {
        if (counts[cls] > 0 && (best == 0 || counts[cls] > counts[best]))
        {
            best = cls;
        }
    }
    return best;
}

// The Civilian: 1 won (the clock ran out with every Engineer up), -1 lost
// (one is down), 0 still going. A loss in the last second still counts.
int SqCivilianOutcome(int standing, int wanted, bool clockUp)
{
    if (standing < wanted)
    {
        return -1;
    }
    return clockUp ? 1 : 0;
}

// "4:07".
void SqFormatClock(int seconds, char[] buffer, int maxlen)
{
    if (seconds < 0)
    {
        seconds = 0;
    }
    FormatEx(buffer, maxlen, "%d:%02d", seconds / 60, seconds % 60);
}

// A side quest comes when the roll (0 to 99) is under the chance (0 to 100).
bool SqChanceHits(int chance, int roll)
{
    return roll < chance;
}
