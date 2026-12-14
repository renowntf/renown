// The system menu's button: at the end of the status strip, and on a phone
// in the top bar. Escape opens the same menu (use-menu-keys.ts). The menu
// holds the sound switch and the Music slider, so the menu music plays only
// on pages that show this button.

import { useMusicControl } from "../music-box";

export function SystemMenuButton({ onOpen }: { onOpen: () => void }) {
	useMusicControl();
	return (
		<button
			aria-haspopup="dialog"
			className="rn-menu"
			data-testid="system-menu-button"
			onClick={onOpen}
			type="button"
		>
			<kbd className="rn-key">Esc</kbd>
			<span>Menu</span>
		</button>
	);
}
