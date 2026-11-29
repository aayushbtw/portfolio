import * as stylex from "@stylexjs/stylex";
import { createThemeCss } from "@tanstack/highlight/theme";
import { githubLightTheme } from "@tanstack/highlight/themes/github-light";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect } from "react";

import interLatin from "~/assets/fonts/inter-latin.woff2?url";
import { Fallback } from "~/components/fallback";
import { config } from "~/lib/config";
import { installClickHaptics } from "~/lib/haptics";
import { colors, fonts, fontSizes, lineHeights } from "~/styles/tokens.stylex";

import appCss from "~/styles/styles.css?url";

// Prose replaces the highlighter's `pre` class but keeps `data-lang`.
const highlightCss = createThemeCss({
  light: githubLightTheme,
  lineNumbersSelector: "pre[data-lang]",
});

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  head: () => ({
    styles: [{ children: highlightCss }],
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "robots", content: "index, follow" },
      { name: "theme-color", content: "#ffffff" },
      { property: "og:locale", content: "en_US" },
      { property: "og:site_name", content: config.name },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: config.socials.twitter },
      { name: "twitter:creator", content: config.socials.twitter },
    ],
    links: [
      // Without it, the font is found only after the CSS is parsed.
      {
        rel: "preload",
        href: interLatin,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "stylesheet", href: appCss },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/apple-touch-icon.png",
      },
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: NotFound,
  errorComponent: ErrorPage,
});

// The first-load entrance waits on client scripts. If JS is disabled or hydration
// never runs, the page reveals itself at rest.
const ENTER_GUARD_CSS =
  "html:not([data-enter]) [data-enter-paused]{animation:none!important;opacity:1!important;visibility:visible!important}html:not([data-enter]) [data-enter-veil]{display:none!important}";

const ENTER_GUARD_JS =
  'document.documentElement.dataset.enter="pending";setTimeout(function(){if(document.documentElement.dataset.enter==="pending")delete document.documentElement.dataset.enter},2500);';

const styles = stylex.create({
  body: {
    backgroundColor: colors.background,
    color: colors.textPrimary,
    fontFamily: fonts.sans,
    fontFeatureSettings: '"cv01", "ss03"',
    fontSize: fontSizes.base,
    lineHeight: lineHeights.prose,
  },
});

function RootDocument({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const pageUrl = `${config.siteUrl}${pathname}`;

  useEffect(() => installClickHaptics(), []);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link href={pageUrl} rel="canonical" />
        <meta content={pageUrl} property="og:url" />
        <HeadContent />
        <DevStyleX />
        <style>{ENTER_GUARD_CSS}</style>
        <script>{ENTER_GUARD_JS}</script>
      </head>
      <body {...stylex.props(styles.body)}>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

// Outside the component: React Compiler can't lower `import()`.
function loadStyleXRuntime() {
  if (import.meta.env.DEV) {
    void import("virtual:stylex:runtime");
  }
}

// Builds append StyleX to appCss. Dev serves it separately, and the runtime
// refetches it as server components add rules.
function DevStyleX() {
  useEffect(loadStyleXRuntime, []);

  return import.meta.env.DEV ? (
    <link href="/virtual:stylex.css" rel="stylesheet" />
  ) : null;
}

function NotFound() {
  return (
    <Fallback
      code="404"
      label="Not found"
      message="This page doesn’t exist or has been moved."
    />
  );
}

function ErrorPage() {
  return (
    <Fallback
      code="Error"
      label="Something went wrong"
      message="This page failed to load. Try again in a moment."
    />
  );
}
