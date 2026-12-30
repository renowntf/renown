// The birthday crate's RED and BLU balloons: in its gift slot
// (portal/birthday-view-art.tsx) and floating up a profile card
// (cosmetics/profile-effects.tsx).

export function Balloons() {
	return (
		<svg aria-hidden="true" viewBox="0 0 64 64">
			<path
				d="M24 36c2 8-4 14 2 24M40 34c-2 9 4 14-1 26"
				fill="none"
				stroke="#3b2a1a"
				strokeWidth="1.5"
			/>
			<ellipse cx="22" cy="22" fill="#b8383b" rx="13" ry="15" />
			<ellipse cx="42" cy="20" fill="#5885a2" rx="13" ry="15" />
			<path d="M20 37h5l-2.5 3ZM40 35h5l-2.5 3Z" fill="#3b2a1a" />
			<ellipse cx="17" cy="15" fill="#fff" opacity=".35" rx="3" ry="5" />
			<ellipse cx="37" cy="13" fill="#fff" opacity=".35" rx="3" ry="5" />
		</svg>
	);
}
