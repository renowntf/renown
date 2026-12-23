// The level boards' names (level-boards.ts), apart from the boards
// themselves: every page checks a name, only some draw a board, and those
// need every weapon.

export const LEVEL_BOARD_SCOPES = [
	"class",
	"classes",
	"weapon",
	"quartermaster",
] as const;
export type LevelBoardScope = (typeof LEVEL_BOARD_SCOPES)[number];

export function isLevelBoardScope(value: unknown): value is LevelBoardScope {
	return (
		typeof value === "string" &&
		(LEVEL_BOARD_SCOPES as readonly string[]).includes(value)
	);
}
