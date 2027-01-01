"use client";

// EXAMPLE DATA for the development preview only. Handlers change local state
// after a short pause, so every flow can be clicked through and screenshot
// without a server. A password or code of "wrong" fails, to show errors.

import { useState } from "react";

import { SecuritySettings } from "@/components/security/security-settings";
import type { PasskeyRow, TotpSetup } from "@/components/security/types";

const EXAMPLE_SETUP: TotpSetup = {
	backupCodes: [
		"EXMPL-4F7K2",
		"EXMPL-9QX3M",
		"EXMPL-2B8RT",
		"EXMPL-7HD5W",
		"EXMPL-6NC4P",
		"EXMPL-3VY8L",
		"EXMPL-5JS2G",
		"EXMPL-8KA6Z",
		"EXMPL-1TU9E",
		"EXMPL-4MW7C",
	],
	totpUri:
		"otpauth://totp/Renown:pete%40example.org?secret=JBSWY3DPEHPK3PXPEXAMPLE&issuer=Renown",
};

const EXAMPLE_PASSKEYS: PasskeyRow[] = [
	{
		createdAt: "2026-11-20T09:12:00Z",
		deviceType: "multiDevice",
		id: "pk-1",
		name: "iPhone",
	},
	{
		createdAt: "2026-12-01T18:40:00Z",
		deviceType: "singleDevice",
		id: "pk-2",
		name: "Windows Hello",
	},
];

function pause(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 400));
}

async function check(value: string, what: string): Promise<void> {
	await pause();
	if (value === "wrong") {
		throw new Error(`That ${what} is not right.`);
	}
}

export function SecurityPreview({ steamOnly }: { steamOnly: boolean }) {
	const [twoFactorOn, setTwoFactorOn] = useState(false);
	const [passkeys, setPasskeys] = useState(EXAMPLE_PASSKEYS);

	return (
		<SecuritySettings
			email={{
				email: steamOnly ? null : "pete@example.org",
				onChange: (address) => check(address, "address"),
				onResendVerification: pause,
				verified: false,
			}}
			passkeys={{
				onAdd: async (name) => {
					await pause();
					setPasskeys((list) => [
						...list,
						{
							createdAt: "2026-12-06T07:04:00Z",
							deviceType: "singleDevice",
							id: `pk-${list.length + 1}`,
							name,
						},
					]);
				},
				onDelete: async (id) => {
					await pause();
					setPasskeys((list) => list.filter((p) => p.id !== id));
				},
				onRename: async (id, name) => {
					await pause();
					setPasskeys((list) =>
						list.map((p) => (p.id === id ? { ...p, name } : p))
					);
				},
				passkeys,
				supported: true,
			}}
			password={{
				hasPassword: !steamOnly,
				onChange: (change) => check(change.currentPassword, "password"),
			}}
			sessions={{ onRevokeOthers: pause }}
			twoFactor={{
				enabled: twoFactorOn,
				needsPassword: !steamOnly,
				onDisable: async (password) => {
					await check(password, "password");
					setTwoFactorOn(false);
				},
				onRegenerateBackupCodes: async (password) => {
					await check(password, "password");
					return EXAMPLE_SETUP.backupCodes;
				},
				onStart: async (password) => {
					await check(password, "password");
					return EXAMPLE_SETUP;
				},
				onVerify: async (code) => {
					await check(code === "000000" ? "wrong" : code, "code");
					setTwoFactorOn(true);
				},
			}}
		/>
	);
}
