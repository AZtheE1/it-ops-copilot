"use client";

import { Children, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownContentProps {
  content: string;
  onCitationClick?: (docCode: string, section: string | null) => void;
}

type CitationClickHandler = (docCode: string, section: string | null) => void;

const INLINE_TOKEN_RE =
  /(\[[A-Z][A-Z0-9]+(?:-[A-Z0-9]+)+(?:\s*(?:·|§)\s*[^\]]+)?\])|(\bERR_[A-Z0-9_]+\b)|(\bINC-\d{4}\b)/g;

function parseCitationToken(token: string): { docCode: string; section: string | null; label: string } {
  const inner = token.slice(1, -1).trim();
  const separatorIndex = inner.search(/[·§]/);
  if (separatorIndex === -1) {
    return { docCode: inner, section: null, label: `[${inner}]` };
  }
  const docCode = inner.slice(0, separatorIndex).trim();
  const rawSection = inner.slice(separatorIndex + 1).trim();
  if (!rawSection) {
    return { docCode, section: null, label: `[${docCode}]` };
  }
  const section = /^\d+$/.test(rawSection) ? `§${rawSection}` : rawSection;
  return { docCode, section, label: `[${docCode} · ${section}]` };
}

function renderInline(text: string, onCitationClick?: CitationClickHandler): ReactNode {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push(text.slice(lastIndex, index));
    }
    const token = match[0];
    if (token.startsWith("[")) {
      const { docCode, section, label } = parseCitationToken(token);
      nodes.push(
        <button
          key={`citation-${key}`}
          type="button"
          title="Inspect citation in Trace Inspector"
          onClick={(event) => {
            event.stopPropagation();
            onCitationClick?.(docCode, section);
          }}
          className="mx-0.5 inline-flex items-center rounded-md border border-hairline bg-subtle px-1.5 py-0.5 align-baseline font-mono text-[11px] text-ink-secondary transition-colors hover:border-ink-muted hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {label}
        </button>,
      );
    } else {
      nodes.push(
        <code
          key={`code-${key}`}
          className="rounded bg-subtle px-1 py-0.5 font-mono text-[12px] text-ink"
        >
          {token}
        </code>,
      );
    }
    key += 1;
    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderChildren(children: ReactNode, onCitationClick?: CitationClickHandler): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === "string") {
      return renderInline(child, onCitationClick);
    }
    if (typeof child === "number") {
      return renderInline(String(child), onCitationClick);
    }
    return child;
  });
}

function createMarkdownComponents(onCitationClick?: CitationClickHandler): Components {
  const inline = (children: ReactNode) => renderChildren(children, onCitationClick);

  return {
    p: ({ children }) => (
      <p className="text-[14px] leading-relaxed text-ink text-pretty">{inline(children)}</p>
    ),
    h1: ({ children }) => (
      <h3 className="text-[14px] font-semibold text-ink">{inline(children)}</h3>
    ),
    h2: ({ children }) => (
      <h3 className="text-[14px] font-semibold text-ink">{inline(children)}</h3>
    ),
    h3: ({ children }) => (
      <h4 className="text-[13px] font-semibold text-ink">{inline(children)}</h4>
    ),
    h4: ({ children }) => (
      <h4 className="text-[12px] font-medium text-ink-secondary">{inline(children)}</h4>
    ),
    ul: ({ children }) => (
      <ul className="my-1 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-relaxed text-ink marker:text-ink-muted">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="my-1 flex list-decimal flex-col gap-1.5 pl-5 text-[14px] leading-relaxed text-ink marker:font-mono marker:text-[11px] marker:text-ink-muted">
        {children}
      </ol>
    ),
    li: ({ children }) => <li className="pl-0.5 text-pretty">{inline(children)}</li>,
    strong: ({ children }) => <strong className="font-semibold text-ink">{inline(children)}</strong>,
    em: ({ children }) => <em className="italic">{inline(children)}</em>,
    del: ({ children }) => <del className="text-ink-muted">{inline(children)}</del>,
    blockquote: ({ children }) => (
      <blockquote className="border-l-2 border-hairline pl-3 text-[13px] text-ink-secondary">
        {children}
      </blockquote>
    ),
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-ink underline decoration-hairline underline-offset-2 transition-colors hover:decoration-ink-muted"
      >
        {inline(children)}
      </a>
    ),
    code: ({ className, children }) => {
      const isBlock = typeof className === "string" && className.includes("language-");
      if (isBlock) {
        return <code className="font-mono text-[12px] text-ink">{children}</code>;
      }
      return (
        <code className="rounded bg-subtle px-1 py-0.5 font-mono text-[12px] text-ink">
          {children}
        </code>
      );
    },
    pre: ({ children }) => (
      <pre className="overflow-x-auto rounded-lg bg-subtle p-3 font-mono text-[12px] leading-relaxed text-ink [&_code]:bg-transparent [&_code]:p-0">
        {children}
      </pre>
    ),
    table: ({ children }) => (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px] text-ink">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-subtle">{children}</thead>,
    th: ({ children }) => (
      <th className="border-b border-hairline px-2.5 py-1.5 text-[11px] font-medium text-ink-muted">
        {inline(children)}
      </th>
    ),
    td: ({ children }) => (
      <td className="border-b border-hairline px-2.5 py-1.5 align-top text-ink">
        {inline(children)}
      </td>
    ),
    hr: () => <hr className="border-hairline" />,
    img: ({ alt }) =>
      alt ? (
        <span className="font-mono text-[11px] text-ink-muted">{`[image: ${alt}]`}</span>
      ) : null,
  };
}

export function MarkdownContent({ content, onCitationClick }: MarkdownContentProps) {
  const components = createMarkdownComponents(onCitationClick);
  return (
    <div className="flex flex-col gap-2.5 break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
