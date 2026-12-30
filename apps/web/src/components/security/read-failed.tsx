/** The security settings could not be read: why, and Retry. */
export function ReadFailed({
	error,
	isStale = false,
	onRetry,
}: Readonly<{
	error: string;
	/** What was read before stays on show under this. */
	isStale?: boolean;
	onRetry: () => void;
}>) {
	return (
		<>
			<p role="alert">
				{isStale ? `These settings may be out of date. ${error}` : error}
			</p>
			<button className="rn-btn" onClick={onRetry} type="button">
				Retry
			</button>
		</>
	);
}
