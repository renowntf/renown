import type { Metadata } from "next";

import { ResetPassword } from "@/components/reset-password";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Choose a new password for your Renown account.",
	noIndex: true,
	path: "/login/reset",
	title: "New password",
});

export default function ResetPasswordPage() {
	return <ResetPassword />;
}
