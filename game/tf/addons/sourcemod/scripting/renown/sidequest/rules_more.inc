#if defined _RENOWN_SQ_RULES_MORE_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_RULES_MORE_INCLUDED

// The rules of the side quests in sidequest/more.inc, with no game state, as
// rules.inc holds those of the first six (tests: sidequest/more_tests.inc).

// Mercs past this many do not revive the Medic any faster.
#define SQ_REVIVE_HANDS 3
// A robot that moved further than this between two looks was teleported.
#define SQ_LINE_STEP 200.0

// The point `travelled` units along a route, and the way it faces there. Past
// the end it is the end. False when the route has no two points.
bool SqRouteAt(const float[][] route, int count, float travelled, float point[3], float &yaw)
{
    if (count < 2)
    {
        return false;
    }
    int leg = 1;
    float length = SqLegLength(route, leg);
    while (travelled > length && leg < count - 1)
    {
        travelled -= length;
        leg++;
        length = SqLegLength(route, leg);
    }
    float share = length > 0.0 ? travelled / length : 1.0;
    share = share < 0.0 ? 0.0 : (share > 1.0 ? 1.0 : share);
    for (int axis = 0; axis < 3; axis++)
    {
        point[axis] = route[leg - 1][axis] + (route[leg][axis] - route[leg - 1][axis]) * share;
    }
    yaw = RadToDeg(ArcTangent2(route[leg][1] - route[leg - 1][1], route[leg][0] - route[leg - 1][0]));
    return true;
}

// From route point leg - 1 to route point leg.
float SqLegLength(const float[][] route, int leg)
{
    float x = route[leg][0] - route[leg - 1][0];
    float y = route[leg][1] - route[leg - 1][1];
    float z = route[leg][2] - route[leg - 1][2];
    return SquareRoot(x * x + y * y + z * z);
}

// Somebody who stood at `from` and now stands at `to` went over the line in
// the direction of ahead (one unit long, flat). half is how far the line
// reaches to each side of its middle.
bool SqLinePassed(const float from[3], const float to[3], const float middle[3], const float ahead[3], float half, float height)
{
    float before = (from[0] - middle[0]) * ahead[0] + (from[1] - middle[1]) * ahead[1];
    float x = to[0] - middle[0];
    float y = to[1] - middle[1];
    float after = x * ahead[0] + y * ahead[1];
    if (before >= 0.0 || after < 0.0 || after - before > SQ_LINE_STEP)
    {
        return false;
    }
    float side = x * -ahead[1] + y * ahead[0];
    return FloatAbs(side) <= half && FloatAbs(to[2] - middle[2]) <= height;
}

// A goal to reach in time without breaking the rule: 1 done, -1 failed, 0
// going on. A broken rule counts before a goal reached in the same moment.
int SqGoalResult(int done, int goal, bool broken, bool timeUp)
{
    if (broken)
    {
        return -1;
    }
    if (done >= goal)
    {
        return 1;
    }
    return timeUp ? -1 : 0;
}

// The revive fills for every merc by the marker, up to SQ_REVIVE_HANDS, and
// slips back at half speed when nobody is.
float SqReviveStep(float filled, int mercs, float elapsed)
{
    if (mercs > 0)
    {
        return filled + elapsed * float(mercs > SQ_REVIVE_HANDS ? SQ_REVIVE_HANDS : mercs);
    }
    filled -= elapsed * 0.5;
    return filled < 0.0 ? 0.0 : filled;
}

// A side quest's XP, at most `most` (0: no limit).
int SqCappedXp(int xp, int most)
{
    return most > 0 && xp > most ? most : xp;
}

// A merc bought an upgrade: fewer credits than a moment ago (below 0: not
// known yet), at the upgrade station.
bool SqBoughtUpgrade(int before, int now, bool atStation)
{
    return atStation && before >= 0 && now < before;
}

// How far along its way something is, 0.0 to 1.0.
float SqShareOf(float passed, float whole)
{
    float share = whole > 0.0 ? passed / whole : 1.0;
    return share < 0.0 ? 0.0 : (share > 1.0 ? 1.0 : share);
}
