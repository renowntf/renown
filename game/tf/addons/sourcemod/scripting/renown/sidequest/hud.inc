#if defined _RENOWN_SQ_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_HUD_INCLUDED

// The side quests' lines at the top of the screen: a title with the clock, then
// one line per thing to keep alive or fill. A thin wrapper over Renown's
// objective line, so moving to the shared objective HUD (#189) changes only
// these functions.

Handle g_SqHud;
char g_SqHudText[320];

void SqHudInit()
{
    if (g_SqHud == null)
    {
        g_SqHud = CreateHudSynchronizer();
    }
}

// "CIVILIAN  4:12".
void SqHudBegin(const char[] title, int secondsLeft)
{
    char clock[16];
    SqFormatClock(secondsLeft, clock, sizeof(clock));
    FormatEx(g_SqHudText, sizeof(g_SqHudText), "%s  %s", title, clock);
}

void SqHudLine(const char[] line)
{
    StrCat(g_SqHudText, sizeof(g_SqHudText), "\n");
    StrCat(g_SqHudText, sizeof(g_SqHudText), line);
}

// "Engineer A  450 / 500" or "Engineer A  down".
void SqHudHealth(const char[] label, int health, int most)
{
    char line[64];
    if (health <= 0)
    {
        FormatEx(line, sizeof(line), "%s  down", label);
    }
    else
    {
        FormatEx(line, sizeof(line), "%s  %d / %d", label, health, most);
    }
    SqHudLine(line);
}

void SqHudDraw(int red, int green, int blue, float hold)
{
    ShowRenownObjectiveHud(g_SqHud, red, green, blue, hold, g_SqHudText);
}

void SqHudClear()
{
    ClearRenownObjectiveHud(g_SqHud);
}
