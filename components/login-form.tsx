"use client";
// Sign-in form. In demo mode the seeded credentials arrive prefilled, so the whole flow is one click.
import { EyeIcon, EyeOffIcon, Loader2Icon } from "lucide-react";
import { useActionState, useState } from "react";
import { signIn, type SignInState } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = { next: string | undefined; prefill: { email: string; password: string } | null };

export function LoginForm({ next, prefill }: Props) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, undefined);
  const [visible, setVisible] = useState(false);

  return (
    <form action={action} className="space-y-5" aria-describedby={state?.error ? "login-error" : undefined}>
      {next ? <input type="hidden" name="next" value={next} /> : null}

      <div className="space-y-2">
        <label htmlFor="email" className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
          Email
        </label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state?.email ?? prefill?.email ?? ""}
          aria-invalid={state?.error ? true : undefined}
          className="h-12 rounded-none border-foreground/15 bg-foreground/[0.03] px-4 text-base"
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="password" className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
          Password
        </label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            required
            defaultValue={prefill?.password ?? ""}
            aria-invalid={state?.error ? true : undefined}
            className="h-12 rounded-none border-foreground/15 bg-foreground/[0.03] px-4 pr-12 text-base"
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
          >
            {visible ? (
              <EyeOffIcon className="size-4" aria-hidden="true" />
            ) : (
              <EyeIcon className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {state?.error ? (
        <p id="login-error" role="alert" className="border-l-2 border-[#dc3c3d] pl-3 text-sm text-foreground/80">
          {state.error}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={pending}
        className="h-12 w-full rounded-full bg-foreground text-base text-background hover:bg-foreground/90"
      >
        {pending ? (
          <>
            <Loader2Icon className="animate-spin" aria-hidden="true" />
            Signing in
          </>
        ) : (
          "Sign in"
        )}
      </Button>
    </form>
  );
}
