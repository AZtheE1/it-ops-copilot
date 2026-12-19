"use client";

import type { ReactNode } from "react";

import { SidebarToggleButton } from "@/components/AppShell";

interface PageHeaderProps {
  title: string;
  actions?: ReactNode;
}

export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-surface px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <SidebarToggleButton />
        <h1 className="truncate text-[14px] font-semibold tracking-tight text-ink">{title}</h1>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}
