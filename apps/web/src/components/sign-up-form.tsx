import { accountNameProblem } from "@renown/game-data";
import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import z from "zod";

import { authClient } from "@/lib/auth-client";
import { OFFLINE } from "@/lib/offline";
import { takeReturnPath } from "@/lib/return-path";
import { useSession } from "@/lib/use-session";

import Loader from "./loader";

export default function SignUpForm({
	onSwitchToSignIn,
}: {
	onSwitchToSignIn: () => void;
}) {
	const router = useRouter();
	const { isPending } = useSession();

	const form = useForm({
		defaultValues: {
			email: "",
			name: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			const call = authClient.signUp.email(
				{
					email: value.email,
					name: value.name,
					password: value.password,
				},
				{
					onError: (error) => {
						toast.error(error.error.message || error.error.statusText);
					},
					onSuccess: () => {
						// Back to the page that asked for an account. Without one,
						// the enlistment form puts the account on the list.
						router.push(takeReturnPath() ?? "/enlist");
						toast.success("Account created");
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
				name: z.string().superRefine((name, check) => {
					const message = accountNameProblem(name);
					if (message) {
						check.addIssue({ code: "custom", message });
					}
				}),
				password: z.string().min(8, "A password has at least 8 characters"),
			}),
		},
	});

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
				<form.Field name="name">
					{(field) => (
						<label htmlFor={field.name}>
							Merc name
							<input
								autoComplete="nickname"
								className="rn-input"
								id={field.name}
								name={field.name}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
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
								autoComplete="new-password"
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
							{isSubmitting ? "Creating account" : "Create account"}
						</button>
					)}
				</form.Subscribe>
			</form>

			<button className="rn-textlink" onClick={onSwitchToSignIn} type="button">
				Have an account? Sign in
			</button>
		</>
	);
}
