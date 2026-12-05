import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  future: {
    hoverOnlyWhenSupported: true,
  },
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
          fill: "hsl(var(--primary-fill))",
          "fill-foreground": "hsl(var(--primary-fill-foreground))",
          "fill-hover": "hsl(var(--primary-fill-hover))",
          "fill-active": "hsl(var(--primary-fill-active))",
        },
        "primary-fill": {
          DEFAULT: "hsl(var(--primary-fill))",
          foreground: "hsl(var(--primary-fill-foreground))",
        },
        emerald: "hsl(var(--emerald))",
        clay: "hsl(var(--clay))",
        terracotta: "hsl(var(--terracotta))",
        amber: "hsl(var(--amber))",
        expense: {
          DEFAULT: "hsl(var(--expense))",
          soft: "hsl(var(--expense-soft))",
          foreground: "hsl(var(--expense-foreground))",
          value: "hsl(var(--expense-value))",
        },
        "invoice-value": "hsl(var(--invoice-value))",
        "income-accent": "hsl(var(--income-accent))",
        "expense-accent": "hsl(var(--expense-accent))",
        "result-accent": "hsl(var(--result-accent))",
        "income-value": "hsl(var(--income-value))",
        "income-line": "hsl(var(--income-line))",
        "expense-line": "hsl(var(--expense-line))",
        "chart-line": "hsl(var(--chart-line))",
        "chart-margin": "hsl(var(--chart-margin))",
        "chart-grid": "hsl(var(--chart-grid))",
        brand: {
          50: "hsl(var(--brand-50))",
          100: "hsl(var(--brand-100))",
          200: "hsl(var(--brand-200))",
          300: "hsl(var(--brand-300))",
          400: "hsl(var(--brand-400))",
          500: "hsl(var(--brand-500))",
          600: "hsl(var(--brand-600))",
          700: "hsl(var(--brand-700))",
          800: "hsl(var(--brand-800))",
          900: "hsl(var(--brand-900))",
        },
        grout: "hsl(var(--grout))",
        "on-surface": "hsl(var(--on-surface))",
        outline: "hsl(var(--outline))",
        "error-text": "hsl(var(--error-text))",
        "surface-lowest": "hsl(var(--surface-lowest))",
        "surface-low": "hsl(var(--surface-low))",
        surface: "hsl(var(--surface))",
        "forest-container": "hsl(var(--forest-container))",
        "forest-high": "hsl(var(--forest-high))",
        "forest-highest": "hsl(var(--forest-highest))",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        gold: {
          DEFAULT: "hsl(var(--gold))",
          foreground: "hsl(var(--gold-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar))",
          foreground: "hsl(var(--sidebar-foreground))",
        },
        "card-surface": "hsl(var(--card-bg))",
        "card-border": "hsl(var(--card-border))",
        "sidebar-surface": "hsl(var(--sidebar-bg))",
        "nav-surface": "hsl(var(--nav-bg))",
        "hero-surface": "hsl(var(--hero-bg))",
        "hero-line": "hsl(var(--hero-border))",
        "control-surface": "hsl(var(--control-bg))",
      },
      boxShadow: {
        // Chaves não podem coincidir com nomes de cor (card/sidebar/surface),
        // senão o Tailwind gera `shadow-color` e anula a sombra.
        panel: "var(--card-shadow)",
        "panel-mobile": "var(--card-shadow-mobile)",
        rail: "var(--sidebar-shadow)",
        nav: "var(--nav-shadow)",
        hero: "var(--hero-shadow)",
        control: "var(--control-shadow)",
      },
      backgroundImage: {
        hero: "var(--hero-gradient)",
        "auth-glow": "var(--auth-glow)",
      },
      borderRadius: {
        lg: "12px",
        md: "8px",
        sm: "6px",
        xl: "16px",
      },
      fontFamily: {
        sans: ["var(--font-body)", "ui-sans-serif", "system-ui", "sans-serif"],
        body: ["var(--font-body)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: [
          "var(--font-display)",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "slide-in-right": {
          from: { transform: "translateX(100%)" },
          to: { transform: "translateX(0)" },
        },
        "slide-up": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 150ms ease-out",
        "slide-in-right": "slide-in-right 200ms ease-out",
        "slide-up": "slide-up 200ms ease-out",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
