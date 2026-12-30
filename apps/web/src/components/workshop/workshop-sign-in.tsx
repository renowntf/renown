// What a visitor who is not signed in sees in the workshop.

import Link from "next/link";

import { keepReturnPath } from "@/lib/return-path";

export function WorkshopSignIn() {
	return (
		<section className="rn-paper ws-paper">
			<h2>Make your own mission</h2>
			<p>
				Pick a map, set the money and the waves, and choose the robots. You see
				each wave as it will look in game. Share the finished mission by link,
				or download it as a TF2 .pop file.
			</p>
			<p>Sign in first, so your missions are kept on your account.</p>
			<div className="ws-actions">
				<Link
					className="rn-btn rn-btn--go"
					href="/login"
					onClick={keepReturnPath}
				>
					Sign in
				</Link>
			</div>
		</section>
	);
}
