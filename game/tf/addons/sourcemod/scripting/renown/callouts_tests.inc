#if defined _RENOWN_CALLOUTS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CALLOUTS_TESTS_INCLUDED

// !callout: unit tests (test build only). Run with the last robots' suite
// (last_robots.inc), which lends it the wait between uses.

int FindRenownTestCallout(const char[] name)
{
    for (int i = 0; i < g_CalloutCount; i++)
    {
        if (StrEqual(g_CalloutNames[i], name))
        {
            return i;
        }
    }
    return -1;
}

void AssertRenownCalloutAt(const char[] name, float x, float y, float z)
{
    char label[96];
    float spot[3];
    spot[0] = x;
    spot[1] = y;
    spot[2] = z;
    int index = FindRenownTestCallout(name);
    FormatEx(label, sizeof(label), "callout: the map has %s", name);
    AssertTrue(label, index != -1);
    if (index != -1)
    {
        FormatEx(label, sizeof(label), "callout: %s is where the map has it", name);
        AssertTrue(label, GetVectorDistance(g_CalloutSpots[index], spot) < 100.0);
    }
}

void PushRenownTestArrow(ArrayList arrows, float x, float y, int side)
{
    any arrow[4];
    arrow[0] = x;
    arrow[1] = y;
    arrow[2] = 0.0;
    arrow[3] = side;
    arrows.PushArray(arrow);
}

void CheckRenownCallouts()
{
    CheckRenownCalloutNames();
    CheckRenownCalloutArrows();
    CheckRenownCalloutMarkers();
    CheckRenownCalloutMenu();
    CheckRenownCalloutMap();
    ClearRenownCallouts();
    AssertEq("callout: map end forgets the places", g_CalloutCount, 0);
}

void CheckRenownCalloutNames()
{
    AssertTrue("callout: sm_callout exists", CommandExists("sm_callout"));
    AssertTrue("callout: sm_callouts exists", CommandExists("sm_callouts"));
    AssertTrue("callout: sm_markers exists", CommandExists("sm_markers"));
    AssertTrue("callout: a plain point name", IsRenownCalloutNameReadable("Loading Gate A"));
    AssertFalse("callout: a translation key", IsRenownCalloutNameReadable("#Badlands_cap_cp3"));
    AssertFalse("callout: a key without its #", IsRenownCalloutNameReadable("Foundry_cap_cp3"));
    AssertFalse("callout: no point name", IsRenownCalloutNameReadable(""));

    float spot[3];
    g_CalloutCount = 0;
    AssertTrue("callout: the first place", AddRenownCallout("Upgrade Station", spot));
    spot[0] = 100.0;
    AssertFalse("callout: another name on the same spot", AddRenownCallout("Front", spot));
    spot[0] = 300.0;
    AssertFalse("callout: the same station's other part", AddRenownCallout("Upgrade Station", spot));
    AssertTrue("callout: another place near it", AddRenownCallout("Front", spot));
    spot[0] = 1000.0;
    AssertTrue("callout: a second station", AddRenownCallout("Upgrade Station", spot));
    AssertFalse("callout: no name, no place", AddRenownCallout("", spot));
    NumberRenownCallouts();
    AssertStrEq("callout: numbered", g_CalloutNames[0], "Upgrade Station 1");
    AssertStrEq("callout: alone, no number", g_CalloutNames[1], "Front");
    AssertStrEq("callout: numbered on", g_CalloutNames[2], "Upgrade Station 2");
    for (int i = 0; i < RENOWN_CALLOUTS_MAX + 4; i++)
    {
        spot[0] += 1000.0;
        AddRenownCallout("Control point", spot);
    }
    AssertEq("callout: never more than fit", g_CalloutCount, RENOWN_CALLOUTS_MAX);
}

void CheckRenownCalloutArrows()
{
    AssertEq("callout: a left arrow", GetRenownCalloutArrowSide("bombpath_arrows_left"), -1);
    AssertEq("callout: a right arrow", GetRenownCalloutArrowSide("bombpath_right_arrows"), 1);
    AssertEq("callout: the high path is no flank", GetRenownCalloutArrowSide("bombpath_holograms_high_left"), 0);
    AssertEq("callout: an arrow of both paths", GetRenownCalloutArrowSide("bombpath_holograms_first"), 0);

    ArrayList arrows = new ArrayList(4);
    float from[3], spot[3];
    AssertFalse("callout: no arrows, no front", FindRenownCalloutFront(arrows, from, spot));
    PushRenownTestArrow(arrows, 0.0, 500.0, 0);
    PushRenownTestArrow(arrows, -100.0, 1000.0, -1);
    AssertFalse("callout: one side only, no flank", FindRenownCalloutFlank(arrows, -1, spot));
    PushRenownTestArrow(arrows, -900.0, 1500.0, -1);
    PushRenownTestArrow(arrows, 100.0, 1000.0, 1);
    PushRenownTestArrow(arrows, 700.0, 1500.0, 1);
    AssertTrue("callout: a front", FindRenownCalloutFront(arrows, from, spot));
    AssertTrue("callout: the front is nearest the robots", spot[1] == 500.0);
    AssertTrue("callout: a left flank", FindRenownCalloutFlank(arrows, -1, spot));
    AssertTrue("callout: the left flank is far from the right path", spot[0] == -900.0);
    AssertTrue("callout: a right flank", FindRenownCalloutFlank(arrows, 1, spot));
    AssertTrue("callout: the right flank is far from the left path", spot[0] == 700.0);
    delete arrows;
}

void CheckRenownCalloutMarkers()
{
    AssertTrue("callout: ids above the sidequests'", GetRenownCalloutAnnotationId(0, 0) > SQ_ANNOTATION_BASE + 6 * (MAXPLAYERS + 1));
    AssertTrue("callout: mercs do not share ids", GetRenownCalloutAnnotationId(2, 0) > GetRenownCalloutAnnotationId(1, MAXPLAYERS));
    AssertTrue("callout: the marker is gone before the next", RENOWN_CALLOUTS_SECONDS <= RENOWN_CALLOUTS_COOLDOWN);
    // On slot 0, which is never a player.
    float now = GetGameTime(), spot[3];
    ResetRenownCalloutsClient(0);
    AssertTrue("callout: ready the first time", GetRenownLastRobotsOnceWait(g_CalloutReadyAt[0], now) == 0.0);
    ShowRenownCallout(0, spot, "Test: Front", now);
    AssertTrue("callout: the marker has an end", g_CalloutUntil[0] == now + RENOWN_CALLOUTS_SECONDS);
    AssertTrue("callout: waits after a use", GetRenownLastRobotsOnceWait(g_CalloutReadyAt[0], now) > RENOWN_CALLOUTS_COOLDOWN - 0.1);
    AssertTrue("callout: ready when the wait is over", GetRenownLastRobotsOnceWait(g_CalloutReadyAt[0], now + RENOWN_CALLOUTS_COOLDOWN + 0.1) == 0.0);
    ResetRenownCalloutsClient(0);
    AssertTrue("callout: a merc who leaves takes the marker", g_CalloutUntil[0] == 0.0);
    // Map end resets every slot: game time starts over on the next map.
    g_CalloutUntil[MaxClients] = now + 5.0;
    g_CalloutReadyAt[MaxClients] = now + 5.0;
    ClearRenownCallouts();
    AssertTrue("callout: map end ends the markers", g_CalloutUntil[MaxClients] == 0.0);
    AssertTrue("callout: map end ends the wait", g_CalloutReadyAt[MaxClients] == 0.0);
}

void CheckRenownCalloutMenu()
{
    char info[96], name[RENOWN_CALLOUTS_NAME], line[64];
    float spot[3], from[3];
    spot[0] = -735.4;
    spot[1] = 12.0;
    spot[2] = 354.0;
    g_CalloutCount = 0;
    AddRenownCallout("Left flank", spot);
    Menu menu = BuildRenownCalloutMenu(from, false);
    AssertEq("callout menu: the place and the switch", menu.ItemCount, 2);
    menu.GetItem(0, info, sizeof(info), _, line, sizeof(line));
    AssertTrue("callout menu: the place's name", StrContains(line, "Left flank") == 0);
    spot[0] = 0.0;
    AssertTrue("callout menu: an item is a place", UnpackRenownCallout(info, name, sizeof(name), spot));
    AssertStrEq("callout menu: the name comes back", name, "Left flank");
    AssertTrue("callout menu: the spot comes back", spot[0] == -735.0 && spot[1] == 12.0 && spot[2] == 354.0);
    menu.GetItem(1, info, sizeof(info));
    AssertStrEq("callout menu: robot markers last", info, "markers");
    AssertFalse("callout menu: the switch is no place", UnpackRenownCallout(info, name, sizeof(name), spot));
    delete menu;
}

// The suites run on mvm_decoy. Its numbers are from the map's entity list.
void CheckRenownCalloutMap()
{
    if (!StrEqual(g_CurrentMap, "mvm_decoy"))
    {
        return;
    }
    KeyValues config = new KeyValues("RenownCallouts");
    ReadRenownCallouts(config, g_CurrentMap);
    AssertRenownCalloutAt("Front", 99.0, 510.0, 355.0);
    AssertRenownCalloutAt("Left flank", -735.0, -515.0, 354.0);
    AssertRenownCalloutAt("Right flank", 540.0, -512.0, 356.0);
    AssertRenownCalloutAt("Bomb hatch", -96.0, -1864.0, 432.0);
    AssertTrue("callout: Decoy's first Upgrade Station", FindRenownTestCallout("Upgrade Station 1") != -1);
    AssertTrue("callout: Decoy's second Upgrade Station", FindRenownTestCallout("Upgrade Station 2") != -1);
    AssertTrue("callout: Decoy's robot spawn", FindRenownTestCallout("Robot spawn") != -1);
    int found = g_CalloutCount;

    // A map's own places come first, and only those it has.
    config.ImportFromString("\"RenownCallouts\"\n{\n\"mvm_decoy\"\n{\n\"Hatch\" { \"entity\" \"capturezone_blue\" }\n\"Nowhere\" { \"entity\" \"renown_no_such_entity\" }\n\"Empty\" { }\n\"High spot\" { \"origin\" \"0 0 5000\" }\n}\n}\n");
    ReadRenownCallouts(config, g_CurrentMap);
    delete config;
    AssertStrEq("callout config: a place by entity comes first", g_CalloutNames[0], "Hatch");
    AssertRenownCalloutAt("Hatch", -96.0, -1864.0, 432.0);
    AssertRenownCalloutAt("High spot", 0.0, 0.0, 5000.0);
    AssertEq("callout config: it takes the automatic one's place", FindRenownTestCallout("Bomb hatch"), -1);
    AssertEq("callout config: an entity the map lacks", FindRenownTestCallout("Nowhere"), -1);
    AssertEq("callout config: a place with nothing in it", FindRenownTestCallout("Empty"), -1);
    AssertEq("callout config: the automatic places stay", g_CalloutCount, found + 1);
}
