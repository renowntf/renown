"use client";

import { EmailSection } from "./email-section";
import { PasskeysSection } from "./passkeys-section";
import { PasswordSection } from "./password-section";
import { SessionsSection } from "./sessions-section";
import { TwoFactorSection } from "./two-factor-section";
import type { SecuritySettingsProps } from "./types";

/** Every security section, in the order a player needs them. */
export function SecuritySettings(props: SecuritySettingsProps) {
	return (
		<div className="rn-sec-stack">
			<TwoFactorSection {...props.twoFactor} />
			<PasskeysSection {...props.passkeys} />
			<SessionsSection {...props.sessions} />
			<EmailSection {...props.email} />
			<PasswordSection {...props.password} />
		</div>
	);
}
