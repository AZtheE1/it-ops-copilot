"use client";

import type { ReactNode } from "react";

import { SidebarToggleButton } from "@/components/AppShell";

interface PageHeaderProps {
  title: string;
  actions?: ReactNode;
}

export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-md border-b border-outline-variant bg-surface-container-lowest px-xl">
      <div className="flex min-w-0 items-center gap-md">
        <SidebarToggleButton />
        <h1 className="truncate font-title text-title-md text-on-surface">{title}</h1>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-sm">{actions}</div> : null}
    </header>
  );
}
