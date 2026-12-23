// The data and handlers the security sections take. The sections make no
// auth calls: wired-security.tsx loads this data from Better Auth and passes
// handlers that call it. A handler that fails throws an Error
// whose message is shown to the player as is.

/** A moment, as Better Auth returns it. */
export type When = Date | string;

/** What enabling two-step sign-in hands back before the code is checked. */
export interface TotpSetup {
	/** One-time recovery codes, shown once. */
	backupCodes: string[];
	/** The otpauth:// URI for authenticator apps. */
	totpUri: string;
}

export interface TwoFactorProps {
	enabled: boolean;
	/** Recovery codes not used yet; null while it is off. */
	codesLeft?: number | null;
	/**
	 * Whether turning it on or off asks for the password. False for accounts
	 * that sign in with Steam only and have no password.
	 */
	needsPassword: boolean;
	/** Called once the person says they saved the recovery codes on show. */
	onCodesSaved?: () => void;
	onDisable: (password: string) => Promise<void>;
	onRegenerateBackupCodes: (password: string) => Promise<string[]>;
	onStart: (password: string) => Promise<TotpSetup>;
	onVerify: (code: string) => Promise<void>;
}

export interface PasskeyRow {
	createdAt: When;
	/** "multiDevice" passkeys sync between devices (iCloud, Google). */
	deviceType?: "singleDevice" | "multiDevice" | null;
	id: string;
	name: string;
}

export interface PasskeysProps {
	onAdd: (name: string) => Promise<void>;
	onDelete: (id: string) => Promise<void>;
	onRename: (id: string, name: string) => Promise<void>;
	passkeys: PasskeyRow[];
	/** False when this browser cannot make passkeys. */
	supported: boolean;
}

export interface SessionRow {
	/** The session of this browser. */
	current: boolean;
	/** Browser and system, "Firefox on Windows". */
	device: string;
	id: string;
	lastActiveAt: When;
	/** Approximate place, when the server knows one. */
	place?: string | null;
}

export interface SessionsProps {
	onRevoke: (id: string) => Promise<void>;
	onRevokeOthers: () => Promise<void>;
	sessions: SessionRow[];
}

export interface EmailProps {
	/**
	 * The account's address, or null when it has none yet (a Steam account
	 * carries a placeholder that is not a mailbox).
	 */
	email: string | null;
	onChange: (newEmail: string) => Promise<void>;
	/** Send the confirm link again. Omit to hide the button. */
	onResendVerification?: () => Promise<void>;
	verified: boolean;
}

export interface PasswordChange {
	currentPassword: string;
	newPassword: string;
	signOutOthers: boolean;
}

export interface PasswordProps {
	hasPassword: boolean;
	onChange: (change: PasswordChange) => Promise<void>;
	/**
	 * Set a first password on an account without one. Omit and an account
	 * without a password sees a note instead of a form.
	 */
	onSet?: (newPassword: string) => Promise<void>;
}

/** A section without its data stays away. */
export interface SecuritySettingsProps {
	email?: EmailProps;
	passkeys: PasskeysProps;
	password?: PasswordProps;
	sessions?: SessionsProps;
	twoFactor: TwoFactorProps;
}
