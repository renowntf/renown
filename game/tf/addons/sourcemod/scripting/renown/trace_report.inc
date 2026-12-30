#if defined _RENOWN_TRACE_REPORT_INCLUDED
    #endinput
#endif
#define _RENOWN_TRACE_REPORT_INCLUDED

// A !report's own id (trace.inc). A merc whose report got no answer sends the
// same words again with the same id, and the API answers the report it
// already has. Included from trace.inc.

// 24 hex digits and the end.
#define RENOWN_REPORT_ID 25

// The last report a merc sent that got no answer yet: its words and its id.
char g_RenownReportText[MAXPLAYERS + 1][500];
char g_RenownReportId[MAXPLAYERS + 1][RENOWN_REPORT_ID];

// Gives the words a merc sends now their id: the one they had, or a new one.
void KeepRenownReport(int client, const char[] text)
{
    if (g_RenownReportId[client][0] != '\0' && StrEqual(g_RenownReportText[client], text))
    {
        return;
    }
    strcopy(g_RenownReportText[client], sizeof(g_RenownReportText[]), text);
    FormatEx(g_RenownReportId[client], sizeof(g_RenownReportId[]), "%08x%08x%08x", GetTime(), GetURandomInt(), GetURandomInt());
}

// The report was answered, or the merc left: the next one is a new report.
void ForgetRenownReport(int client)
{
    g_RenownReportText[client][0] = '\0';
    g_RenownReportId[client][0] = '\0';
}

#if defined RENOWN_TESTS
#include <testing>

// Slot 0 is the console, which never files a report.
public void RenownTest_ReportId()
{
    char first[RENOWN_REPORT_ID], again[RENOWN_REPORT_ID], other[RENOWN_REPORT_ID], later[RENOWN_REPORT_ID];
    ForgetRenownReport(0);
    KeepRenownReport(0, "no xp after wave 3");
    strcopy(first, sizeof(first), g_RenownReportId[0]);
    KeepRenownReport(0, "no xp after wave 3");
    strcopy(again, sizeof(again), g_RenownReportId[0]);
    KeepRenownReport(0, "the bomb is stuck");
    strcopy(other, sizeof(other), g_RenownReportId[0]);
    ForgetRenownReport(0);
    KeepRenownReport(0, "the bomb is stuck");
    strcopy(later, sizeof(later), g_RenownReportId[0]);
    ForgetRenownReport(0);
    AssertEq("an id fits what the API takes", strlen(first), RENOWN_REPORT_ID - 1);
    AssertStrEq("the same words sent again are the same report", again, first);
    AssertFalse("other words are another report", StrEqual(other, first));
    AssertFalse("the same words after an answer are a new report", StrEqual(later, other));
    AssertStrEq("nothing stays", g_RenownReportId[0], "");
}
#endif
