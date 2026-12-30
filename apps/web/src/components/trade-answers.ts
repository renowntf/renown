// What checks the trading post's answers. It knows every tradable item, so
// use-trades.ts, which runs on every page, loads it only with an answer.

export {
	parseLiveTrade,
	parseTradeBoard,
	parseTradeOffer,
	parseTradePartners,
	parseTradePlayer,
	parseTradeStacks,
} from "@renown/game-data";
