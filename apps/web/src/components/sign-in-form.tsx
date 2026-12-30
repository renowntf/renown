import { useForm } from "@tanstack/react-form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import z from "zod";

import { authClient } from "@/lib/auth-client";
import { useMailSending } from "@/lib/mail-client";
import { OFFLINE } from "@/lib/offline";
import { takeReturnPath } from "@/lib/return-path";
import { useSession } from "@/lib/use-session";

import Loader from "./loader";
import { SignInCode } from "./second-step/sign-in-code";

export default function SignInForm({
	onSwitchToSignUp,
}: {
	onSwitchToSignUp: () => void;
}) {
	const router = useRouter();
	const { isPending, refetch } = useSession();
	const mailSending = useMailSending();
	// The password was right and the account has an authenticator app: the API
	// waits for a code before it signs the person in.
	const [needsCode, setNeedsCode] = useState(false);
	const signedIn = () => {
		router.push(takeReturnPath() ?? "/enlist");
		toast.success("Signed in");
	};

	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			const call = authClient.signIn.email(
				{
					email: value.email,
					password: value.password,
				},
				{
					onError: (error) => {
						toast.error(error.error.message || error.error.statusText);
					},
					onSuccess: ({ data }) => {
						if (data?.twoFactorRedirect) {
							setNeedsCode(true);
							return;
						}
						signedIn();
					},
				}
			);
			await call.catch(() => {
				// The call never reached the API: no answer, so no onError.
				toast.error(OFFLINE);
			});
		},
		validators: {
			onSubmit: z.object({
				email: z.email("That is not an email address"),
				password: z.string().min(8, "A password has at least 8 characters"),
			}),
		},
	});

	if (needsCode) {
		return (
			<SignInCode
				onBack={() => setNeedsCode(false)}
				onDone={() => {
					refetch();
					signedIn();
				}}
			/>
		);
	}

	if (isPending) {
		return <Loader />;
	}

	return (
		<>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
			>
				<form.Field name="email">
					{(field) => (
						<label htmlFor={field.name}>
							Email
							<input
								autoComplete="email"
								className="rn-input"
								id={field.name}
								name={field.name}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								type="email"
								value={field.state.value}
							/>
							{field.state.meta.errors.map((error) => (
								<span className="rn-field__error" key={error?.message}>
									{error?.message}
								</span>
							))}
						</label>
					)}
				</form.Field>

				<form.Field name="password">
					{(field) => (
						<label htmlFor={field.name}>
							Password
							<input
								autoComplete="current-password"
								className="rn-input"
								id={field.name}
								name={field.name}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								type="password"
								value={field.state.value}
							/>
							{field.state.meta.errors.map((error) => (
								<span className="rn-field__error" key={error?.message}>
									{error?.message}
								</span>
							))}
						</label>
					)}
				</form.Field>

				<form.Subscribe
					selector={(state) => ({
						canSubmit: state.canSubmit,
						isSubmitting: state.isSubmitting,
					})}
				>
					{({ canSubmit, isSubmitting }) => (
						<button
							className="rn-btn"
							disabled={!canSubmit || isSubmitting}
							type="submit"
						>
							{isSubmitting ? "Signing in" : "Sign in with email"}
						</button>
					)}
				</form.Subscribe>
			</form>

			{mailSending === "yes" ? (
				<Link className="rn-textlink" href="/login/reset">
					Forgot your password?
				</Link>
			) : null}
			<button className="rn-textlink" onClick={onSwitchToSignUp} type="button">
				No account yet? Create one
			</button>
		</>
	);
}
