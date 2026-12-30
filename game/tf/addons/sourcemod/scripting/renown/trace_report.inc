#if defined _RENOWN_TRACE_REPORT_INCLUDED
    #endinput
#endif
#define _RENOWN_TRACE_REPORT_INCLUDED

// A !report's own id (trace.inc). A merc whose report got no answer sends the
// same words again with the same id, and the API answers the report it
// already has. The API's answer goes to the merc's chat, or to their console
// when they typed it there (#893). Included from trace.inc.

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

#if defined _ripext_included_
// When each merc may send their next report.
float g_RenownTraceReportNext[MAXPLAYERS + 1];

public void OnRenownReportSent(HTTPResponse response, any ask)
{
    char reportId[16];
    JSONObject data = response.Status == HTTPStatus_Created ? view_as<JSONObject>(response.Data) : null;
    if (data == null || !data.GetString("reportId", reportId, sizeof(reportId)))
    {
        reportId[0] = '\0';
    }
    AnswerRenownReport(ask, reportId);
}

// Tells who asked (PackRenownTimerAsk) the report's number, or that it did
// not arrive when there is none. A merc who left is told nothing.
void AnswerRenownReport(int ask, const char[] reportId)
{
    int client = GetClientOfUserId(ask >> 4);
    if (client == 0)
    {
        return;
    }
    if (reportId[0] == '\0')
    {
        g_RenownTraceReportNext[client] = 0.0;
        RenownTimerTell(ask, "{error}Report not sent.{reset} Try again, or use {value}renown.tf/report{reset}");
        return;
    }
    ForgetRenownReport(client);
    RenownTimerTell(ask, "Report {value}%s{reset} sent to staff with this match", reportId);
    RenownTimerTell(ask, "Quote that number if you follow up");
}
#endif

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
#if defined _ripext_included_
    CheckRenownReportAnswer();
#endif
}

#if defined _ripext_included_
// The answer goes to the chat a merc typed in, and to nobody once they left.
void CheckRenownReportAnswer()
{
    int merc = CreateRenownExpTestMerc("Report");
    AssertTrue("a stand-in merc joined", merc > 0);
    ReplySource source = SetCmdReplySource(SM_REPLY_TO_CHAT);
    int chat = PackRenownTimerAsk(merc, 0);
    SetCmdReplySource(SM_REPLY_TO_CONSOLE);
    int console = PackRenownTimerAsk(merc, 0);
    SetCmdReplySource(source);
    int userId = GetClientUserId(merc);

    KeepRenownReport(merc, "no xp after wave 3");
    g_RenownTraceReportNext[merc] = 100.0;
    // The next user id: nobody has it yet, as after a merc left.
    AnswerRenownReport((userId + 1) << 4, "R-1");
    bool goneKeeps = g_RenownReportId[merc][0] != '\0' && g_RenownTraceReportNext[merc] == 100.0;
    AnswerRenownReport(chat, "");
    bool failedKeeps = g_RenownReportId[merc][0] != '\0' && g_RenownTraceReportNext[merc] == 0.0;
    g_RenownTraceReportNext[merc] = 100.0;
    AnswerRenownReport(chat, "R-1");
    bool sentForgets = g_RenownReportId[merc][0] == '\0' && g_RenownTraceReportNext[merc] == 100.0;
    g_RenownTraceReportNext[merc] = 0.0;
    ForgetRenownReport(merc);
    DropRenownExpTestMerc(merc);

    AssertEq("a report typed in chat is answered in chat", chat, userId << 4);
    AssertEq("one from the console in the console", console, (userId << 4) | 1);
    AssertTrue("a merc who left changes nothing for the others", goneKeeps);
    AssertTrue("one that did not arrive may go again at once, with its id", failedKeeps);
    AssertTrue("one that arrived is done, and the minute stays", sentForgets);
}
#endif
#endif
