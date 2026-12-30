import { ensureAccountIndexes } from "./account-indexes";
import { ensureAchievementIndexes } from "./achievement-store";
import { ensureAnnouncementIndexes } from "./announcement-store";
import { ensureBarIndexes } from "./bar-store";
import { ensureBirthdayIndexes } from "./birthday-store";
import { ensureChatModerationIndexes } from "./chat/chat-moderation-store";
import { ensureChatIndexes } from "./chat/chat-store";
import { ensurePartyChatIndexes } from "./chat/party-chat";
import { ensureClassClearIndexes } from "./class-clear-store";
import { ensureCollectorIndexes } from "./collector-store";
import { ensureCommunityGoalIndexes } from "./community-goals-store";
import { ensureContractPayoutIndexes } from "./contract-payout-store";
import { ensureContractRotationIndexes } from "./contract-rotation-store";
import { ensureCountryIndexes } from "./country-store";
import { ensureDailyDutyIndexes } from "./daily-duty-store";
import { ensureDiscordIndexes } from "./discord/link-store";
import { ensureAccountLinkIndexes } from "./github/account-links-store";
import { ensureMailIndexes } from "./mail/monthly-mail";
import { ensureMasteryIndexes } from "./mastery-store";
import { ensureNotificationIndexes } from "./notification-store";
import { ensurePlayerMissionIndexes } from "./player-mission-store";
import { ensurePrivateServerIndexes } from "./private-server-store";
import { ensureRecruitIndexes } from "./recruit-drive";
import { ensureReviewIndexes } from "./review-queues";
import { ensureRobotLogIndexes } from "./robot-log-store";
import { ensureRotationClearIndexes } from "./rotation-clear-store";
import { ensureMatchRatingIndexes } from "./routes/match-ratings";
import { ensureMvmStatsIndexes } from "./routes/mvm-stats";
import { ensureRunStatsIndexes } from "./routes/run-stats";
import { ensureSiteRatingIndexes } from "./routes/site-ratings";
import { ensureXpromoIndexes } from "./routes/xpromo";
import { ensureRunPickIndexes } from "./run-picks-store";
import { ensureSeasonPassIndexes } from "./season-pass-store";
import { ensureSecondStepIndexes } from "./second-step-news";
import { ensureServiceBadgeIndexes } from "./service-store";
import { ensureShowcaseIndexes } from "./showcase-store";
import { ensureStaffIndexes } from "./staff-store";
import { ensureReadIndexes } from "./store";
import { ensureSurgeIndexes } from "./surge-store";
import { ensureTicketIndexes } from "./tickets/ticket-store";
import { ensureTimerIndexes } from "./timer-indexes";
import { ensureTraceIndexes } from "./trace/trace-store";
import { ensureTradeIndexes } from "./trading/sweep";
import { ensureWeaponMasteryIndexes } from "./weapon-mastery-store";
import { ensureWorkshopRunIndexes } from "./workshop-run-store";

/**
 * The indexes the API makes at start: unique ones among them are what keep a
 * payout, a claim or a mark to one row. The model tests (src/tear) make them
 * on their own database the same way.
 */
export const STARTUP_INDEXES = [
	ensureReadIndexes,
	ensureTimerIndexes,
	ensureRunStatsIndexes,
	ensureMvmStatsIndexes,
	ensureRobotLogIndexes,
	ensureWeaponMasteryIndexes,
	ensureAchievementIndexes,
	ensureMasteryIndexes,
	ensureCollectorIndexes,
	ensureContractPayoutIndexes,
	ensureContractRotationIndexes,
	ensureRotationClearIndexes,
	ensureClassClearIndexes,
	ensureCountryIndexes,
	ensureRecruitIndexes,
	ensureShowcaseIndexes,
	ensurePlayerMissionIndexes,
	ensurePrivateServerIndexes,
	ensureWorkshopRunIndexes,
	ensureServiceBadgeIndexes,
	ensureBirthdayIndexes,
	ensureDailyDutyIndexes,
	ensureMatchRatingIndexes,
	ensureSiteRatingIndexes,
	ensureXpromoIndexes,
	ensureCommunityGoalIndexes,
	ensureSeasonPassIndexes,
	ensureNotificationIndexes,
	ensureMailIndexes,
	ensureAnnouncementIndexes,
	ensureSurgeIndexes,
	ensureRunPickIndexes,
	ensureChatIndexes,
	ensurePartyChatIndexes,
	ensureChatModerationIndexes,
	ensureStaffIndexes,
	ensureDiscordIndexes,
	ensureAccountLinkIndexes,
	ensureBarIndexes,
	ensureAccountIndexes,
	ensureTraceIndexes,
	ensureReviewIndexes,
	ensureTicketIndexes,
	ensureSecondStepIndexes,
	ensureTradeIndexes,
] as const;
