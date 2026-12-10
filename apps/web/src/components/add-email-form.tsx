"use client";

// Adds an email and password to an account that signs in with Steam only
// (the API's /renown/add-email, packages/auth/src/lib/add-email.ts). When the
// address already has a Renown account, that account's password joins the
// two into this one; the API says which happened.

import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import z from "zod";

import { addEmailDoneLine } from "@/lib/account-sign-in";
import { authClient } from "@/lib/auth-client";

const ADD_EMAIL_PATH = "/renown/add-email";

type AddEmailAnswer = { email: string; joined: boolean };

export default function AddEmailForm({
	onAdded,
}: {
	/** Called once the API took the address, with its line for the page. */
	onAdded: (line: string) => void;
}) {
	const [problem, setProblem] = useState<string | null>(null);

	const form = useForm({
		defaultValues: { email: "", password: "" },
		onSubmit: async ({ value }) => {
			setProblem(null);
			const { data, error } = await authClient.$fetch<AddEmailAnswer>(
				ADD_EMAIL_PATH,
				{ body: value, method: "POST" }
			);
			if (error || !data) {
				setProblem(
					error?.message || "The email could not be added. Try again."
				);
				return;
			}
			onAdded(addEmailDoneLine(data.joined));
		},
		validators: {
			onSubmit: z.object({
				email: z.email("That is not an email address"),
				password: z.string().min(8, "A password has at least 8 characters"),
			}),
		},
	});

	return (
		<form
			data-testid="add-email-form"
			onSubmit={(e) => {
				e.preventDefault();
				e.stopPropagation();
				form.handleSubmit();
			}}
		>
			<form.Field name="email">
				{(field) => (
					<label htmlFor="add-email">
						Email
						<input
							autoComplete="email"
							className="rn-input"
							id="add-email"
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
					<label htmlFor="add-email-password">
						Password
						<input
							autoComplete="new-password"
							className="rn-input"
							id="add-email-password"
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

			{problem ? (
				<p className="rn-account__note" data-good="false" role="alert">
					{problem}
				</p>
			) : null}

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
						{isSubmitting ? "Adding" : "Add email"}
					</button>
				)}
			</form.Subscribe>
		</form>
	);
}
