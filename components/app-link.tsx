"use client";
// next/link that keeps the demo ?fixture= scenario when navigating between app screens.
import Link from "next/link";
import type { ComponentProps } from "react";
import { useFixtureQuery } from "./use-api";

export function AppLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const q = useFixtureQuery();
  const target = q && !href.includes("fixture=") ? `${href}${href.includes("?") ? "&" : "?"}${q.slice(1)}` : href;
  return <Link href={target} {...props} />;
}
