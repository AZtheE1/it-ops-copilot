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
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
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

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3 md:px-6">
            <div className="flex items-center gap-2">
              <BookOpen size={14} className="text-ink-muted" aria-hidden="true" />
              <span className="text-[12px] font-medium text-ink">Active documents</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {loading ? "…" : documents.length}
              </span>
            </div>
            <p className="text-[12px] text-ink-muted">
              {role === "it_admin"
                ? "IT Admin scope · public + admin runbooks"
                : role === "employee"
                  ? "Employee scope · public documents only"
                  : "Role scope pending verification"}{" "}
              · filtered server-side
            </p>
          </div>

          {error ? (
            <ErrorBanner error={error} onRetry={refresh} className="mx-4 mt-3 rounded-md md:mx-6" />
          ) : null}

          {loading ? (
            <ListSkeleton rows={5} />
          ) : error ? null : documents.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-16 text-center">
              <BookOpen size={20} className="text-ink-muted" aria-hidden="true" />
              <p className="text-[13px] font-medium text-ink">No active documents visible</p>
              <p className="max-w-md text-[12px] leading-relaxed text-ink-muted">
                Your verified role scope returned no active documents. Confirm the seed migrations
                have been applied.
              </p>
            </div>
          ) : (
            <div className="w-full">
              <div
                className={`hidden gap-4 border-b border-hairline px-4 py-2 md:px-6 lg:grid ${GRID_COLS}`}
              >
                {["Document", "Category", "Access", "Version", "Owner", "Updated"].map((label) => (
                  <span
                    key={label}
                    className="text-[11px] font-medium uppercase tracking-wider text-ink-muted"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <ul className="divide-y divide-hairline">
                {documents.map((document) => (
                  <li
                    key={document.id}
                    className={`grid grid-cols-1 gap-1.5 px-4 py-3 md:px-6 lg:items-center lg:gap-4 ${GRID_COLS}`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-ink-secondary">
                        {document.doc_code}
                      </span>
                      <p
                        className="mt-0.5 text-[13px] font-medium text-ink"
                        title={document.title}
                      >
                        {document.title}
                      </p>
                      {document.source_path ? (
                        <p className="mt-0.5 truncate font-mono text-[11px] text-ink-muted">
                          {document.source_path}
                        </p>
                      ) : null}
                    </div>

                    <div className="text-[12px] text-ink-secondary">
                      <span className="mr-1 text-[11px] text-ink-muted lg:hidden">Category:</span>
                      {titleCase(document.category)}
                    </div>

                    <div>
                      <AccessLevelBadge level={document.access_level} />
                    </div>

                    <div className="font-mono text-[11px] tabular-nums text-ink-secondary">
                      <span className="mr-1 font-body text-[11px] text-ink-muted lg:hidden">
                        Version:
                      </span>
                      v{document.version}
                    </div>

                    <div className="text-[12px] text-ink-secondary">
                      <span className="mr-1 text-[11px] text-ink-muted lg:hidden">Owner:</span>
                      {document.owner_team}
                    </div>

                    <div className="font-mono text-[11px] tabular-nums text-ink-muted">
                      <span className="mr-1 font-body text-[11px] lg:hidden">Updated:</span>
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
