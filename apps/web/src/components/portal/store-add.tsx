"use client";

// Add to cart, or in words why nothing can go in the cart now.

/** Goes in a row of buttons that wraps: the words take a line of their own. */
export function AddToCart({
	onAdd,
	onRetry,
	refusal,
}: {
	onAdd: () => void;
	/** Opens the cart again after it did not open; null when that is no help. */
	onRetry: (() => void) | null;
	refusal: string | null;
}) {
	return (
		<>
			{refusal ? (
				<p
					className="mc-cart__line mc-cart__line--bad"
					id="mc-add-why"
					role="status"
					style={{ flexBasis: "100%" }}
				>
					{refusal}
				</p>
			) : null}
			{onRetry ? (
				<button className="mc-btn mc-btn--go" onClick={onRetry} type="button">
					Try again
				</button>
			) : (
				<button
					aria-describedby={refusal ? "mc-add-why" : undefined}
					className="mc-btn mc-btn--go"
					data-sound="cart"
					disabled={refusal !== null}
					onClick={onAdd}
					type="button"
				>
					Add to cart
				</button>
			)}
		</>
	);
}
