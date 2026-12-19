import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        subtle: "var(--bg-subtle)",
        hairline: "var(--border)",
        ink: {
          DEFAULT: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },
        accent: {
          DEFAULT: "var(--accent-btn)",
          fg: "var(--accent-btn-fg)",
        },
        tier1: "#10B981",
        tier2: "#0EA5E9",
        tool: "#F59E0B",
        tier3: "#4F46E5",
        refusal: "#E11D48",
      },
      borderRadius: {
        sm: "4px",
        DEFAULT: "6px",
        md: "8px",
        lg: "10px",
        xl: "12px",
        full: "9999px",
      },
      spacing: {
        xs: "4px",
        sm: "8px",
        md: "12px",
        lg: "16px",
        xl: "24px",
        "2xl": "32px",
      },
      fontFamily: {
        display: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        headline: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        title: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        body: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        label: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        mono: [
          "var(--font-jetbrains-mono)",
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      fontSize: {
        "display-md": ["28px", { lineHeight: "34px", letterSpacing: "-0.5px", fontWeight: "600" }],
        "headline-lg": [
          "20px",
          { lineHeight: "28px", letterSpacing: "-0.25px", fontWeight: "600" },
        ],
        "headline-md": [
          "16px",
          { lineHeight: "24px", letterSpacing: "-0.15px", fontWeight: "600" },
        ],
        "title-md": ["14px", { lineHeight: "20px", letterSpacing: "0px", fontWeight: "600" }],
        "body-md": ["14px", { lineHeight: "22px", letterSpacing: "0px", fontWeight: "400" }],
        "body-sm": ["13px", { lineHeight: "20px", letterSpacing: "0px", fontWeight: "400" }],
        "label-lg": ["13px", { lineHeight: "18px", letterSpacing: "0px", fontWeight: "500" }],
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "0.1px", fontWeight: "500" }],
        "label-sm": ["12px", { lineHeight: "16px", letterSpacing: "0.3px", fontWeight: "600" }],
        "mono-md": ["13px", { lineHeight: "20px", letterSpacing: "0px", fontWeight: "500" }],
        "mono-sm": ["12px", { lineHeight: "16px", letterSpacing: "0px", fontWeight: "500" }],
        "mono-xs": ["11px", { lineHeight: "16px", letterSpacing: "0px", fontWeight: "500" }],
      },
      transitionDuration: {
        "state-change": "120ms",
      },
      transitionTimingFunction: {
        "state-change": "ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
