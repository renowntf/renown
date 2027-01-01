// The string of Festivizer lights: one box for each of the bulbs' three
// frames, which take turns (styles/smissmas/chrome.css).

/** The string along the top edge of the box it is in. */
export function StringLights({ className = "" }: { className?: string }) {
	return (
		<span aria-hidden="true" className={`rn-lights ${className}`}>
			<i />
			<i />
			<i />
		</span>
	);
}
