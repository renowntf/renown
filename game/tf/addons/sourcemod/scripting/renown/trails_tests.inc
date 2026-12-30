#if defined _RENOWN_TRAILS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TRAILS_TESTS_INCLUDED

// Unit test: a saved trail looks the way it did when it was picked (#675).
// Trails Chroma is a plugin of its own, so this takes in its trail list and
// effects, with their own state. Included from tests.inc.

#include <trails-definitions>
#include <trails-special-effects>
#include <trails-utils>
#include <trails/configs>
#include <trails/effects>

// Slot 0 is the server's, so no merc has it.
#define RENOWN_TRAIL_TEST_CLIENT 0

public void RenownTest_SavedTrails()
{
    int client = RENOWN_TRAIL_TEST_CLIENT;
    // The cookie of a merc who is there before the list is read.
    gI_TrailCount = 0;
    AssertFalse("no saved trail", SelectSavedTrail(client, ""));
    AssertTrue("a saved trail is taken", SelectSavedTrail(client, "0"));
    AssertFalse("nothing is drawn without a list", IsTrailInList(gI_SelectedTrail[client]));
    AssertTrue("the trail list loads", LoadTrailsConfig());
    AssertTrue("the choice is still there", IsTrailInList(gI_SelectedTrail[client]));
    StartSelectedTrailEffects(client);
    AssertEq("the list starts the effect of a saved Spectrum Cycle", view_as<int>(gM_SpectrumCycleMode[client]), view_as<int>(SpectrumCycleMode_RedToYellow));

    int cycles = 0;
    int breaths = 0;
    int bows = 0;
    char saved[8];
    TrailColor color;
    float width;
    for (int trail = 0; trail < gI_TrailCount; trail++)
    {
        // A slot nobody picked a trail in: every effect is off and at zero.
        DisableAllSpecialEffects(client);
        gC_DynamicColor[client].R = 0;
        gC_DynamicColor[client].G = 0;
        gC_DynamicColor[client].B = 0;
        gI_DynamicAlpha[client] = 0;
        gF_DynamicWidth[client] = 0.0;
        IntToString(trail, saved, sizeof(saved));
        SelectSavedTrail(client, saved);
        // A velocity trail reads the merc's speed, and has no state.
        if (gT_Trails[trail].ColorType != ColorType_VelocityBased)
        {
            GetClientSpecificColorFromTrail(client, gT_Trails[trail], color);
        }
        GetClientSpecificWidthFromTrail(client, gT_Trails[trail], width);
        if (gT_Trails[trail].ColorType == ColorType_SpectrumCycle)
        {
            cycles++;
            AssertTrue("a saved Spectrum Cycle is not black", color.R + color.G + color.B > 0);
        }
        if (gT_Trails[trail].ColorType != ColorType_VelocityBased && IsBreathingTrail(gT_Trails[trail]))
        {
            breaths++;
            AssertTrue("a saved breathing trail is not invisible", color.A > gT_Trails[trail].BreathingMinAlpha);
        }
        if (IsBowTrail(gT_Trails[trail]))
        {
            bows++;
            AssertTrue("a saved bow trail has its width", width > gT_Trails[trail].BowMinWidth);
        }
    }
    AssertTrue("the list has a trail of each effect", cycles > 0 && breaths > 0 && bows > 0);

    // The effect of the merc who had the slot before is off again.
    SelectSavedTrail(client, "-1");
    AssertEq("no trail: no colour cycle", view_as<int>(gM_SpectrumCycleMode[client]), view_as<int>(SpectrumCycleMode_Off));
    AssertEq("no trail: no breathing", view_as<int>(gM_BreathingMode[client]), view_as<int>(BreathingMode_Off));
    AssertEq("no trail: no bow", view_as<int>(gM_BowMode[client]), view_as<int>(BowMode_Off));
    SelectSavedTrail(client, "254");
    AssertFalse("a trail that left the list is not drawn", IsTrailInList(gI_SelectedTrail[client]));
    AssertEq("and the choice is kept", gI_SelectedTrail[client], 254);
    gI_SelectedTrail[client] = TRAILS_NONE;
}
