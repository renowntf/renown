#if defined _RENOWN_ROBOT_LABELS_LOG_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_LABELS_LOG_INCLUDED

// One log line for each wave about the names over charged robots
// (robot_labels.inc): how many were shown, the most at once, how many robots
// got none, and the most edicts the server used.
//
// Included from robot_labels.inc.

// In a wave the edicts are counted every this many ticks, for the log.
#define RENOWN_ROBOT_LABELS_COUNT_TICKS 20

int g_RobotLabelsTicks;
// This robot is in the wave's numbers already.
bool g_RobotLabelShown[MAXPLAYERS + 1];
bool g_RobotLabelSkipped[MAXPLAYERS + 1];
// The wave's numbers, for its one log line.
bool g_RobotLabelsWaveOpen;
int g_RobotLabelsWave;
int g_RobotLabelsWaveShown;
int g_RobotLabelsWaveSkipped;
int g_RobotLabelsWaveMost;
int g_RobotLabelsWaveEdicts;

// The wave's number is kept: an Expedition is on the next one once it clears.
void TrackRenownRobotLabelsWave()
{
    if (!g_LiveWaveRunning)
    {
        CloseRenownRobotLabelsWave();
        return;
    }
    if (g_RobotLabelsWaveOpen)
    {
        return;
    }
    g_RobotLabelsWaveOpen = true;
    g_RobotLabelsWave = g_Wave;
    g_RobotLabelsWaveShown = 0;
    g_RobotLabelsWaveSkipped = 0;
    g_RobotLabelsWaveMost = 0;
    g_RobotLabelsWaveEdicts = 0;
    g_RobotLabelsTicks = 0;
}

void CloseRenownRobotLabelsWave()
{
    if (!g_RobotLabelsWaveOpen)
    {
        return;
    }
    g_RobotLabelsWaveOpen = false;
    // Only an Expedition charges robots.
    if (g_RobotLabelsWaveShown == 0 && g_RobotLabelsWaveSkipped == 0 && !RenownRareGradesActive())
    {
        return;
    }
    LogMessage("Renown robot labels, wave %d: %d shown, %d at once at most, %d skipped, %d of %d edicts at most", g_RobotLabelsWave, g_RobotLabelsWaveShown, g_RobotLabelsWaveMost, g_RobotLabelsWaveSkipped, g_RobotLabelsWaveEdicts, GetMaxEntities());
}

void NoteRenownRobotLabelEdicts(int used)
{
    if (used > g_RobotLabelsWaveEdicts)
    {
        g_RobotLabelsWaveEdicts = used;
    }
}

// Once for each robot, however often a Spy cloaks.
void NoteRenownRobotLabelShown(int client)
{
    int count = CountRenownRobotLabels();
    if (count > g_RobotLabelsWaveMost)
    {
        g_RobotLabelsWaveMost = count;
    }
    if (!g_RobotLabelShown[client])
    {
        g_RobotLabelShown[client] = true;
        g_RobotLabelsWaveShown++;
    }
}

void NoteRenownRobotLabelSkipped(int client)
{
    if (!g_RobotLabelSkipped[client])
    {
        g_RobotLabelSkipped[client] = true;
        g_RobotLabelsWaveSkipped++;
    }
}
