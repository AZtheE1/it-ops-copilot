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
          className="mx-0.5 inline-flex items-center rounded-sm border border-primary/20 bg-primary-container px-xs py-0.5 align-baseline font-mono text-mono-xs text-primary transition-colors duration-state-change ease-state-change hover:bg-primary hover:text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {label}
        </button>,
      );
    } else {
      nodes.push(
        <code
          key={`code-${key}`}
          className="rounded-sm border border-outline-variant bg-surface-container-low px-xs py-0.5 font-mono text-mono-sm text-on-surface"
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
      <p className="font-body text-body-md leading-relaxed text-on-surface text-pretty">{inline(children)}</p>
    ),
    h1: ({ children }) => (
      <h3 className="font-title text-title-md text-on-surface">{inline(children)}</h3>
    ),
    h2: ({ children }) => (
      <h3 className="font-title text-title-md text-on-surface">{inline(children)}</h3>
    ),
    h3: ({ children }) => (
      <h4 className="font-title text-title-md text-on-surface">{inline(children)}</h4>
    ),
    h4: ({ children }) => (
      <h4 className="font-label text-label-lg text-on-surface">{inline(children)}</h4>
    ),
    ul: ({ children }) => (
      <ul className="my-xs flex list-disc flex-col gap-xs pl-lg font-body text-body-md text-on-surface marker:text-outline">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="my-xs flex list-decimal flex-col gap-xs pl-lg font-body text-body-md text-on-surface marker:font-mono marker:text-mono-xs marker:text-outline">
        {children}
      </ol>
    ),
    li: ({ children }) => <li className="pl-0.5 text-pretty">{inline(children)}</li>,
    strong: ({ children }) => <strong className="font-semibold text-on-surface">{inline(children)}</strong>,
    em: ({ children }) => <em className="italic">{inline(children)}</em>,
    del: ({ children }) => <del className="text-on-surface-variant">{inline(children)}</del>,
    blockquote: ({ children }) => (
      <blockquote className="border-l-2 border-primary/40 pl-md font-body text-body-sm text-on-surface-variant">
        {children}
      </blockquote>
    ),
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-primary underline decoration-primary/30 underline-offset-2 transition-colors hover:decoration-primary"
      >
        {inline(children)}
      </a>
    ),
    code: ({ className, children }) => {
      const isBlock = typeof className === "string" && className.includes("language-");
      if (isBlock) {
        return <code className="font-mono text-mono-sm text-on-surface">{children}</code>;
      }
      return (
        <code className="rounded-sm border border-outline-variant bg-surface-container-low px-xs py-0.5 font-mono text-mono-sm text-on-surface">
          {children}
        </code>
      );
    },
    pre: ({ children }) => (
      <pre className="overflow-x-auto rounded-md border border-outline-variant bg-surface p-md font-mono text-mono-sm text-on-surface [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0">
        {children}
      </pre>
    ),
    table: ({ children }) => (
      <div className="overflow-x-auto rounded-md border border-outline-variant">
        <table className="w-full border-collapse text-left font-body text-body-sm text-on-surface">
          {children}
        </table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-surface-container-low">{children}</thead>,
    th: ({ children }) => (
      <th className="border-b border-outline-variant px-sm py-xs font-label text-label-sm text-on-surface-variant">
        {inline(children)}
      </th>
    ),
    td: ({ children }) => (
      <td className="border-b border-outline-variant/70 px-sm py-xs align-top text-on-surface">
        {inline(children)}
      </td>
    ),
    hr: () => <hr className="border-outline-variant" />,
    img: ({ alt }) =>
      alt ? (
        <span className="font-mono text-mono-xs text-outline">{`[image: ${alt}]`}</span>
      ) : null,
  };
}

export function MarkdownContent({ content, onCitationClick }: MarkdownContentProps) {
  const components = createMarkdownComponents(onCitationClick);
  return (
    <div className="flex flex-col gap-sm break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
