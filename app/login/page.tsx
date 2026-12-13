// Sign in (Lane 1). Demo mode prefills the seeded credentials; live/upload mode never does.
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowLeftIcon, ShieldCheckIcon } from "lucide-react";
import { instrumentSans, jetbrainsMono } from "@/components/landing/fonts";
import { LoginForm } from "@/components/login-form";
import { prefillCredentials, safeNext } from "@/lib/demo-auth";

export const metadata = { title: "Sign in — Recoup" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main
      className={`${instrumentSans.variable} ${jetbrainsMono.variable} landing-theme relative grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]`}
    >
      <section className="relative z-10 flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <Link
          href="/"
          prefetch={false}
          className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          <span className="font-display text-2xl tracking-tight text-foreground">Recoup</span>
        </Link>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">Welcome back</p>
          <h1 className="mt-4 text-balance font-display text-5xl leading-[0.98] tracking-tight sm:text-6xl">
            Check your rent.
          </h1>
          <p className="mt-4 text-pretty text-muted-foreground">
            Sign in to see what your lease says you owe, and what your invoice says you were charged.
          </p>
          <div className="mt-10">
            <Suspense fallback={<div className="h-72" aria-hidden="true" />}>
              <LoginPanel searchParams={searchParams} />
            </Suspense>
          </div>
        </div>

        <p className="mx-auto max-w-md text-xs text-muted-foreground">
          Recoup flags potential discrepancies. It is not legal advice. Nothing is sent without your approval.
        </p>
      </section>

      <aside className="relative hidden overflow-hidden border-l border-foreground/10 lg:block" aria-hidden="true">
        <Image
          src="/images/bridge.png"
          alt=""
          fill
          loading="lazy"
          sizes="(min-width: 1024px) 55vw, 1px"
          className="object-cover opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-background via-background/40 to-background/10" />
        <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-transparent" />
        <figure className="absolute inset-x-12 bottom-14 max-w-lg">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-foreground/60">Rent, checked</p>
          <p className="mt-4 text-balance font-display text-4xl leading-tight tracking-tight">
            Paying rent is automated. Checking it should be too.
          </p>
        </figure>
      </aside>
    </main>
  );
}

async function LoginPanel({ searchParams }: { searchParams: SearchParams }) {
  await connection(); // credentials/env are read per request, never baked into the prerender
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeNext(rawNext);
  const prefill = prefillCredentials();

  return (
    <>
      <LoginForm next={next} prefill={prefill} />
      {prefill ? (
        <div className="mt-8 flex gap-3 border border-foreground/10 bg-foreground/[0.025] p-4 text-sm">
          <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-medium">Demo account</p>
            <p className="text-muted-foreground">
              Credentials are prefilled. This account shows sample data only, not a real renter&apos;s records.
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-xs">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{prefill.email}</dd>
              <dt className="text-muted-foreground">Password</dt>
              <dd className="break-all">{prefill.password}</dd>
            </dl>
          </div>
        </div>
      ) : null}
    </>
  );
}
