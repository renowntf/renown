import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import z from "zod";

import { authClient } from "@/lib/auth-client";

import Loader from "./loader";

export default function SignInForm({
	onSwitchToSignUp,
}: {
	onSwitchToSignUp: () => void;
}) {
	const router = useRouter();
	const { isPending } = authClient.useSession();

	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			await authClient.signIn.email(
				{
					email: value.email,
					password: value.password,
				},
				{
					onError: (error) => {
						toast.error(error.error.message || error.error.statusText);
					},
					onSuccess: () => {
						router.push("/dashboard");
						toast.success("Signed in");
					},
				}
			);
		},
		validators: {
			onSubmit: z.object({
				email: z.email("That is not an email address"),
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

			<button className="rn-textlink" onClick={onSwitchToSignUp} type="button">
				No account yet? Create one
			</button>
		</>
	);
}
