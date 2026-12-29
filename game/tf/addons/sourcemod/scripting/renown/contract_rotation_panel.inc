#if defined _RENOWN_CONTRACT_ROTATION_PANEL_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACT_ROTATION_PANEL_INCLUDED

// The contracts a merc tracks on renown.tf (contract-tracked.ts), as the side
// panel shows them (side_panel.inc): name, objective and progress, or name
// and progress alone when there is less room. A finished one leaves, and so
// does one from an ended day or week. Included from contract_rotation.inc.

// game-data CONTRACT_TRACK_MAX.
#define RENOWN_TRACKED_MAX 3
// Three of the longest: title, objective, two counts and the breaks.
#define RENOWN_TRACKED_BYTES 720

bool IsRenownRotationTracked(int client, int slot)
{
    return g_RenownRotationTracked[client][slot] && !g_RenownRotationDone[client][slot];
}

// The tracked contracts in at most `room` bytes. Empty when none is tracked,
// or when even the short lines do not fit.
void FormatRenownTracked(int client, int room, char[] buffer, int maxlen)
{
    char text[RENOWN_TRACKED_BYTES];
    JoinRenownTracked(client, true, text, sizeof(text));
    if (strlen(text) > room)
    {
        JoinRenownTracked(client, false, text, sizeof(text));
    }
    if (strlen(text) > room)
    {
        text[0] = '\0';
    }
    strcopy(buffer, maxlen, text);
}

static void JoinRenownTracked(int client, bool objectives, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    int shown = 0;
    for (int kind = RENOWN_ROTATION_DAILY; kind <= RENOWN_ROTATION_WEEKLY; kind++)
    {
        if (!IsRenownRotationCurrent(client, kind))
        {
            continue;
        }
        int base = GetRenownRotationSlotBase(kind);
        for (int slot = base; slot < base + g_RenownRotationCount[client][kind] && shown < RENOWN_TRACKED_MAX; slot++)
        {
            if (!IsRenownRotationTracked(client, slot))
            {
                continue;
            }
            if (shown > 0)
            {
                StrCat(buffer, maxlen, objectives ? "\n \n" : "\n");
            }
            StrCat(buffer, maxlen, g_RenownRotationTitle[client][slot]);
            if (objectives && g_RenownRotationText[client][slot][0] != '\0')
            {
                StrCat(buffer, maxlen, "\n");
                StrCat(buffer, maxlen, g_RenownRotationText[client][slot]);
            }
            char count[32];
            FormatEx(count, sizeof(count), "%s%d/%d", objectives ? "\n" : "  ", g_RenownRotationProgress[client][slot], g_RenownRotationGoal[client][slot]);
            StrCat(buffer, maxlen, count);
            shown++;
        }
    }
}

#if defined RENOWN_TESTS
static void SetRenownTrackedTest(int slot, const char[] title, const char[] text, int progress, int goal)
{
    strcopy(g_RenownRotationTitle[0][slot], RENOWN_ROTATION_TITLE_LENGTH, title);
    strcopy(g_RenownRotationText[0][slot], RENOWN_ROTATION_TEXT_LENGTH, text);
    g_RenownRotationProgress[0][slot] = progress;
    g_RenownRotationGoal[0][slot] = goal;
    g_RenownRotationDone[0][slot] = false;
    g_RenownRotationTracked[0][slot] = true;
}

// Client 0 is nobody, so its slots are free for these texts.
void TestRenownTracked()
{
    char text[256];
    int weekly = GetRenownRotationSlotBase(RENOWN_ROTATION_WEEKLY);
    g_RenownRotationKnown[0] = true;
    g_RenownRotationCount[0][RENOWN_ROTATION_DAILY] = 2;
    g_RenownRotationCount[0][RENOWN_ROTATION_WEEKLY] = 1;
    g_RenownRotationResetsAt[0][RENOWN_ROTATION_DAILY] = GetTime() + 600;
    g_RenownRotationResetsAt[0][RENOWN_ROTATION_WEEKLY] = GetTime() + 600;
    SetRenownTrackedTest(0, "Tank Buster", "Destroy 3 tanks", 1, 3);
    SetRenownTrackedTest(1, "Scrap Run", "Destroy 200 robots", 40, 200);
    SetRenownTrackedTest(weekly, "Field Medic", "Heal 9000 health", 0, 9000);
    g_RenownRotationTracked[0][1] = false;

    FormatRenownTracked(0, 252, text, sizeof(text));
    AssertStrEq("tracked contracts show name, objective and progress", text, "Tank Buster\nDestroy 3 tanks\n1/3\n \nField Medic\nHeal 9000 health\n0/9000");
    FormatRenownTracked(0, 40, text, sizeof(text));
    AssertStrEq("with less room, name and progress", text, "Tank Buster  1/3\nField Medic  0/9000");
    FormatRenownTracked(0, 20, text, sizeof(text));
    AssertStrEq("with no room, nothing", text, "");

    g_RenownRotationDone[0][0] = true;
    FormatRenownTracked(0, 252, text, sizeof(text));
    AssertStrEq("a finished contract leaves the panel", text, "Field Medic\nHeal 9000 health\n0/9000");
    g_RenownRotationResetsAt[0][RENOWN_ROTATION_WEEKLY] = GetTime() - 1;
    FormatRenownTracked(0, 252, text, sizeof(text));
    AssertStrEq("so does one from last week", text, "");

    // Under the timer, alone, and in turn when both do not fit.
    g_RenownRotationResetsAt[0][RENOWN_ROTATION_WEEKLY] = GetTime() + 600;
    strcopy(text, sizeof(text), "Wave 5\n");
    AddRenownSideTracked(0, false, text, sizeof(text));
    AssertStrEq("contracts under the timer", text, "Wave 5\n \nField Medic\nHeal 9000 health\n0/9000");
    text[0] = '\0';
    AddRenownSideTracked(0, false, text, sizeof(text));
    AssertStrEq("contracts without a timer", text, "Field Medic\nHeal 9000 health\n0/9000");
    char full[256];
    for (int index = 0; index < 240; index++)
    {
        full[index] = 'a';
    }
    full[240] = '\0';
    strcopy(text, sizeof(text), full);
    AddRenownSideTracked(0, false, text, sizeof(text));
    AssertStrEq("a timer that fills the panel keeps its turn", text, full);
    AddRenownSideTracked(0, true, text, sizeof(text));
    AssertStrEq("then the contracts have theirs", text, "Field Medic\nHeal 9000 health\n0/9000");

    g_RenownRotationKnown[0] = false;
    strcopy(text, sizeof(text), "Wave 5\n");
    AddRenownSideTracked(0, true, text, sizeof(text));
    AssertStrEq("nothing tracked, the timer alone", text, "Wave 5\n");
    g_RenownRotationDone[0][0] = false;
    g_RenownRotationTracked[0][0] = false;
    g_RenownRotationTracked[0][weekly] = false;
}
#endif
