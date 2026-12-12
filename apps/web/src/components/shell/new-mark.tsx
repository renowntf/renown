// The gold "!" on a tab or a page switch: something new there, or something
// that waits for you (new-marks.ts). Gold, so it never reads as the red
// counts (shell/new-mark.css).

export function NewMark({ className }: { className?: string }) {
	return (
		<span
			aria-label="New"
			className={className ? `rn-new ${className}` : "rn-new"}
			role="img"
		>
			!
		</span>
	);
}
