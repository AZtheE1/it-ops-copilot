"use client";

import { BookOpen, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { AccessLevelBadge, RoleBadge } from "@/components/Badges";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ListSkeleton } from "@/components/ListSkeleton";
import { PageHeader } from "@/components/PageHeader";
import { getDocuments } from "@/lib/api";
import { toApiError, type ApiError } from "@/lib/errors";
import { formatUtc, titleCase } from "@/lib/format";
import type { DocumentRow } from "@/lib/types";

const GRID_COLS =
  "lg:grid-cols-[minmax(0,2.3fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.55fr)_minmax(0,1fr)_minmax(0,1.1fr)]";

function DocumentsContent() {
  const { token, role, roleLoading } = useAuth();
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getDocuments(token)
      .then((rows) => {
        if (!cancelled) {
          setDocuments(Array.isArray(rows) ? rows : []);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setDocuments([]);
          setError(toApiError(caught));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  const refresh = () => setReloadKey((current) => current + 1);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Knowledge Docs"
        actions={
          <>
            <RoleBadge role={role} loading={roleLoading} />
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              aria-label="Refresh documents"
              title="Refresh documents"
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={loading ? "animate-spin" : ""}
                aria-hidden="true"
              />
            </button>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-lg py-xl md:px-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
          <div className="flex flex-wrap items-center justify-between gap-sm rounded-md border border-outline-variant bg-surface-container-lowest px-md py-sm">
            <div className="flex items-center gap-sm">
              <BookOpen size={15} className="text-primary" aria-hidden="true" />
              <span className="font-label text-label-md text-on-surface">Active documents</span>
              <span className="inline-flex min-w-[28px] items-center justify-center rounded-full border border-outline-variant bg-surface-container-low px-sm py-0.5 font-mono text-mono-xs text-on-surface-variant tabular-nums">
                {loading ? "…" : documents.length}
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              {role === "it_admin"
                ? "IT Admin scope · public + admin runbooks"
                : role === "employee"
                  ? "Employee scope · public documents only"
                  : "Role scope pending verification"}{" "}
              · filtered server-side before rows are returned
            </p>
          </div>

          {error ? <ErrorBanner error={error} onRetry={refresh} /> : null}

          {loading ? (
            <ListSkeleton rows={5} />
          ) : error ? null : documents.length === 0 ? (
            <div className="flex flex-col items-center gap-sm rounded-lg border border-dashed border-outline-variant bg-surface-container-lowest px-lg py-2xl text-center">
              <BookOpen size={22} className="text-outline" aria-hidden="true" />
              <p className="font-title text-title-md text-on-surface">No active documents visible</p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Your verified role scope returned no active documents. Confirm the seed migrations
                have been applied.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-outline-variant bg-surface-container-lowest">
              <div
                className={`hidden gap-md border-b border-outline-variant bg-surface-container-low px-md py-sm lg:grid ${GRID_COLS}`}
              >
                {["Document", "Category", "Access", "Version", "Owner", "Updated"].map((label) => (
                  <span
                    key={label}
                    className="font-label text-label-sm uppercase tracking-wider text-outline"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <ul className="divide-y divide-outline-variant">
                {documents.map((document) => (
                  <li
                    key={document.id}
                    className={`grid grid-cols-1 gap-sm px-md py-md lg:items-center lg:gap-md ${GRID_COLS}`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-sm">
                        <span className="font-mono text-mono-sm text-primary">
                          {document.doc_code}
                        </span>
                      </div>
                      <p
                        className="mt-xs font-title text-title-md text-on-surface"
                        title={document.title}
                      >
                        {document.title}
                      </p>
                      {document.source_path ? (
                        <p className="mt-0.5 truncate font-mono text-mono-xs text-outline">
                          {document.source_path}
                        </p>
                      ) : null}
                    </div>

                    <div className="font-body text-body-sm text-on-surface-variant">
                      <span className="mr-xs font-label text-label-sm text-outline lg:hidden">
                        Category:
                      </span>
                      {titleCase(document.category)}
                    </div>

                    <div>
                      <AccessLevelBadge level={document.access_level} />
                    </div>

                    <div className="font-mono text-mono-xs text-on-surface-variant tabular-nums">
                      <span className="mr-xs font-label text-label-sm text-outline lg:hidden">
                        Version:
                      </span>
                      v{document.version}
                    </div>

                    <div className="font-body text-body-sm text-on-surface-variant">
                      <span className="mr-xs font-label text-label-sm text-outline lg:hidden">
                        Owner:
                      </span>
                      {document.owner_team}
                    </div>

                    <div className="font-mono text-mono-xs text-outline tabular-nums">
                      <span className="mr-xs font-label text-label-sm text-outline lg:hidden">
                        Updated:
                      </span>
                      {formatUtc(document.updated_at)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function DocsPage() {
  return <DocumentsContent />;
}
