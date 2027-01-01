import { keepReturnPath } from "@/lib/return-path";

export const SIGNED_OUT = "You are signed out on this device.";

/** The security settings could not be read: why, and the way on. */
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
			{error === SIGNED_OUT ? (
				// A full load, so recovery codes still on show ask first.
				<a className="rn-btn" href="/login" onClick={keepReturnPath}>
					Sign in again
				</a>
			) : (
				<button className="rn-btn" onClick={onRetry} type="button">
					Try again
				</button>
			)}
		</>
	);
}
