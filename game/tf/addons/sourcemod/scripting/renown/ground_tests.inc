#if defined _RENOWN_GROUND_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GROUND_TESTS_INCLUDED

// Routes without a nav mesh (ground_graph.inc) and the objective's fallback
// (run_objective.inc): the walkable-rise rule, the breadcrumb spacing, the
// shortest walk, one-way drops, the raid's straight lines and when an
// objective waits for a route. The graph is built by hand far outside any
// map, without traces, and cleared again after. Included from tests.inc.

public void RenownTest_GroundRules()
{
    float flat[3] = { 0.0, 0.0, 0.0 };
    float ahead[3] = { 100.0, 0.0, 0.0 };
    float step[3] = { 0.0, 0.0, 40.0 };
    float wall[3] = { 20.0, 0.0, 100.0 };
    float ramp[3] = { 100.0, 0.0, 100.0 };
    float ledge[3] = { 100.0, 0.0, -200.0 };
    float cliff[3] = { 100.0, 0.0, -300.0 };
    AssertTrue("level ground is walkable", IsRenownGroundRiseWalkable(flat, ahead));
    AssertTrue("a step up is walkable", IsRenownGroundRiseWalkable(flat, step));
    AssertFalse("a wall is not", IsRenownGroundRiseWalkable(flat, wall));
    AssertTrue("a 45 degree ramp is walkable", IsRenownGroundRiseWalkable(flat, ramp));
    AssertTrue("a ledge can be dropped from", IsRenownGroundRiseWalkable(flat, ledge));
    AssertFalse("the ledge cannot be climbed back", IsRenownGroundRiseWalkable(ledge, flat));
    AssertFalse("a drop past fall damage is no road", IsRenownGroundRiseWalkable(flat, cliff));

    AssertTrue("no nav mesh: the first failed plan waits", ShouldRenownObjectiveWait(1, false));
    AssertTrue("no nav mesh: the second waits", ShouldRenownObjectiveWait(RENOWN_OBJECTIVE_GROUND_WAVES - 1, false));
    AssertFalse("no nav mesh: the last try switches it off", ShouldRenownObjectiveWait(RENOWN_OBJECTIVE_GROUND_WAVES, false));
    AssertFalse("with a nav mesh a failed plan switches it off at once", ShouldRenownObjectiveWait(1, true));
}

// A row A B C D 150 apart, a detour A E D, a ledge D F that only drops, and
// G far from everything.
public void RenownTest_GroundGraph()
{
    ResetRenownGround();
    // No map anchors: the graph is only what this test builds.
    g_GroundAnchorsDone = true;
    float base = 60000.0;
    float a[3], b[3], c[3], d[3], e[3], f[3], g[3];
    SetRenownGroundTestSpot(a, base, 0.0, 0.0);
    SetRenownGroundTestSpot(b, base + 150.0, 0.0, 0.0);
    SetRenownGroundTestSpot(c, base + 300.0, 0.0, 0.0);
    SetRenownGroundTestSpot(d, base + 450.0, 0.0, 0.0);
    SetRenownGroundTestSpot(e, base + 150.0, 150.0, 0.0);
    SetRenownGroundTestSpot(f, base + 600.0, 0.0, -200.0);
    SetRenownGroundTestSpot(g, base + 5000.0, 0.0, 0.0);
    int na = AddRenownGroundNode(a, false, false);
    int nb = AddRenownGroundNode(b, true, false);
    int nc = AddRenownGroundNode(c, true, false);
    int nd = AddRenownGroundNode(d, true, false);
    int ne = AddRenownGroundNode(e, true, false);
    int nf = AddRenownGroundNode(f, true, false);
    AddRenownGroundNode(g, true, false);
    LinkRenownGroundTestBoth(na, nb);
    LinkRenownGroundTestBoth(nb, nc);
    LinkRenownGroundTestBoth(nc, nd);
    LinkRenownGroundTestBoth(na, ne);
    LinkRenownGroundTestBoth(ne, nd);
    LinkRenownGroundNodes(nd, nf);
    AssertEq("seven nodes", g_GroundNodeCount, 7);
    AssertEq("one anchor", g_GroundAnchorCount, 1);
    AssertEq("six breadcrumbs", g_GroundCrumbCount, 6);

    float near[3];
    SetRenownGroundTestSpot(near, base + 10.0, 10.0, 0.0);
    AssertFalse("a crumb beside a node is no new node", IsRenownGroundNodeNew(near));
    near[2] += 100.0;
    AssertTrue("a crumb on the floor above is", IsRenownGroundNodeNew(near));
    AssertEq("a spot beside A snaps to A", FindRenownGroundNode(a), na);
    float nowhere[3];
    SetRenownGroundTestSpot(nowhere, base + 2500.0, 0.0, 0.0);
    AssertEq("a spot far from every node snaps to none", FindRenownGroundNode(nowhere), -1);

    float length;
    AssertTrue("A reaches D", BuildRenownGroundPath(a, d, length));
    AssertTrue("the shortest walk is the row (450), not the detour (547)", FloatAbs(length - 450.0) < 1.0);
    AssertEq("the route is A B C D", g_EscortScratchCount, 4);
    AssertTrue("its second waypoint is B", GetVectorDistance(g_EscortScratch[1], b) < 1.0);
    AssertTrue("D drops to F", BuildRenownGroundPath(d, f, length));
    AssertFalse("F does not climb back to D", BuildRenownGroundPath(f, d, length));
    AssertFalse("G is linked to nothing", BuildRenownGroundPath(a, g, length));
    AssertTrue("A can reach D", IsRenownGroundReachable(na, d));
    AssertTrue("D can reach F down the ledge", IsRenownGroundReachable(nd, f));
    AssertFalse("F cannot reach D", IsRenownGroundReachable(nf, d));
    AssertFalse("nothing reaches G", IsRenownGroundReachable(na, g));
    AssertFalse("A is no end from A", IsRenownGroundReachable(na, a));
    AssertFalse("no start node reaches nothing", IsRenownGroundReachable(-1, d));
    AssertTrue("A is a linked spot", IsRenownGroundSpotLinked(a));
    AssertFalse("G is not", IsRenownGroundSpotLinked(g));

    ArrayList spots = new ArrayList(3);
    CollectRenownGroundSpots(spots);
    // F only has a way in and G none: neither starts a route.
    AssertEq("route ends come from the five nodes with a way out", spots.Length, 5);
    delete spots;

    // The raid counts a walk the graph does not link as the straight line
    // times the winding.
    g_GroundStraight = true;
    AssertTrue("raid: F to D as a straight line", BuildRenownGroundPath(f, d, length));
    AssertTrue("raid: 250 straight is 312 of walking", FloatAbs(length - 250.0 * RENOWN_GROUND_STRAIGHT_WINDING) < 1.0);
    AssertTrue("raid: G is a spot too", IsRenownGroundSpotLinked(g));
    g_GroundStraight = false;

    // A new node changes the graph: the cached search runs again.
    float h[3];
    SetRenownGroundTestSpot(h, base + 150.0, -100.0, 0.0);
    int nh = AddRenownGroundNode(h, true, false);
    LinkRenownGroundNodes(na, nh);
    AssertTrue("A reaches the new node H", BuildRenownGroundPath(a, h, length));
    AssertTrue("the walk to H is straight (about 180)", FloatAbs(length - GetVectorDistance(a, h)) < 1.0);

    ResetRenownGround();
    AssertEq("a reset empties the graph", g_GroundNodeCount, 0);
}

void SetRenownGroundTestSpot(float spot[3], float x, float y, float z)
{
    spot[0] = x;
    spot[1] = y;
    spot[2] = z + 60000.0;
}

void LinkRenownGroundTestBoth(int first, int second)
{
    LinkRenownGroundNodes(first, second);
    LinkRenownGroundNodes(second, first);
}
