import * as stylex from "@stylexjs/stylex";
import {
  Children,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  colors,
  durations,
  easings,
  fontSizes,
  layout,
  lineHeights,
  media,
  space,
} from "~/styles/tokens.stylex";

const rise = stylex.keyframes({
  from: {
    opacity: 0,
    transform: "translateY(12px)",
  },
});

const settle = stylex.keyframes({
  from: {
    opacity: 0,
    transform: "translateY(6px)",
  },
});

const fade = stylex.keyframes({
  from: { opacity: 0 },
});

const ENTER_DELAY_MS = 50;

const STAGGER_MS = 160;

// The hero mark's travel already opened the page, so the cascade after it runs tighter.
const ANCHORED_STAGGER_MS = 110;

const NAV_STAGGER_MS = 50;

// Five rows land inside one STAGGER_MS slot, so a list finishes before the next section starts.
const ROW_STAGGER_MS = 30;

// Five rows land inside one ANCHORED_STAGGER_MS slot to keep the same cascade order.
const ANCHORED_ROW_STAGGER_MS = 20;

// A stalled font must never keep the page hidden.
const FONT_TIMEOUT_MS = 500;

type DocumentReady = "pending" | "ready" | "skipped";

type EnterPhase =
  | { readonly kind: "none" }
  | { readonly kind: "nav" }
  | { readonly kind: "holding" }
  | { readonly kind: "playing" }
  | { readonly kind: "skipped" };

interface EnterState {
  readonly delay: number;
  readonly paused: boolean;
  readonly rowStagger: number;
}

/** The first-load entrance this block is part of, or null outside it. */
const EnterContext = createContext<EnterState | null>(null);

/** The first-load entrance this block is part of, for blocks with their own. */
function usePageEnter() {
  return useContext(EnterContext);
}

// Module scope outlives route changes, so only the first document load staggers in.
let entered = false;

/** True once any page has mounted, so later navigations skip the first-load entrance. */
function hasEntered() {
  return entered;
}

function waitForDocumentReady(
  onReady: (status: "ready" | "skipped") => void
): (() => void) | undefined {
  if (document.documentElement.dataset.enter === undefined) {
    onReady("skipped");

    return undefined;
  }

  document.documentElement.dataset.enter = "active";

  let done = false;
  let frame = 0;

  function proceed() {
    if (done) {
      return;
    }

    done = true;

    // Two frames, so layout after the font swap commits before motion starts.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        onReady("ready");
      });
    });
  }

  const timer = window.setTimeout(proceed, FONT_TIMEOUT_MS);

  async function waitForFonts() {
    await document.fonts.ready;
    proceed();
  }

  void waitForFonts();

  return () => {
    done = true;
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}

/** Pending until fonts have loaded and the page has painted a settled frame. */
function useDocumentReady(enabled = true): DocumentReady {
  const [status, setStatus] = useState<DocumentReady>(
    enabled ? "pending" : "ready"
  );

  useEffect(
    () => (enabled ? waitForDocumentReady(setStatus) : undefined),
    [enabled]
  );

  return enabled ? status : "ready";
}

/** Delay and play state for one element of the first-load entrance. */
function enterTiming(enter: EnterState, offset = 0) {
  return {
    "data-enter-paused": enter.paused ? "" : undefined,
    style: {
      animationDelay: `${enter.delay + offset}ms`,
      animationPlayState: enter.paused ? "paused" : "running",
    } satisfies React.CSSProperties,
  };
}

const styles = stylex.create({
  enter: {
    animationDuration: durations.enter,
    animationFillMode: "both",
    animationName: { default: rise, [media.reducedMotion]: fade },
    animationTimingFunction: easings.out,
  },
  // Every page after the first: the same language as the first load, quicker.
  navEnter: {
    animationDuration: durations.navigate,
    animationFillMode: "both",
    animationName: { default: settle, [media.reducedMotion]: fade },
    animationTimingFunction: easings.out,
  },
  rowEnter: {
    animationDuration: durations.enter,
    animationFillMode: "both",
    animationName: { default: settle, [media.reducedMotion]: fade },
    animationTimingFunction: easings.out,
  },
  page: {
    display: "flex",
    flexDirection: "column",
    gap: layout.sectionGap,
  },
  compact: {
    gap: space.lg,
  },
  header: {
    display: "flex",
    flexDirection: "column",
    gap: space.sm,
    position: "relative",
  },
  heading: {
    display: "flex",
    flexDirection: "column",
    gap: space.xs,
  },
  title: {
    alignItems: "center",
    color: colors.textPrimary,
    display: "flex",
    gap: 6,
    letterSpacing: "-0.1px",
    lineHeight: lineHeights.row,
  },
  description: {
    color: colors.textSecondary,
  },
  meta: {
    color: colors.textMuted,
    fontSize: fontSizes.sm,
    fontVariantNumeric: "tabular-nums",
    lineHeight: lineHeights.row,
  },
  metaRow: {
    alignItems: "center",
    columnGap: space.md,
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space.xs,
  },
  sectionTitle: {
    color: colors.textMuted,
    lineHeight: lineHeights.row,
  },
});

function resolveEnterPhase(
  initial: EnterPhase,
  status: DocumentReady
): EnterPhase {
  if (initial.kind !== "holding") {
    return initial;
  }

  if (status === "skipped") {
    return { kind: "skipped" };
  }

  if (status === "ready") {
    return { kind: "playing" };
  }

  return initial;
}

function Page({
  anchorFirst = false,
  children,
  enter = false,
  enterReady,
  variant = "page",
}: {
  /** Leaves the first child in place on the first load, for a caller that animates its parts itself. */
  anchorFirst?: boolean;
  children: React.ReactNode;
  /** Plays the slower signature entrance on the first document load. */
  enter?: boolean;
  /** Holds the first-load entrance until the caller's own opening finishes. */
  enterReady?: DocumentReady;
  variant?: "compact" | "page";
}) {
  // Server and first client render agree: neither has navigated yet.
  // oxlint-disable-next-line react/hook-use-state -- read once on mount, never set
  const [initial] = useState<EnterPhase>(() => {
    if (entered) {
      return { kind: "nav" };
    }

    return enter ? { kind: "holding" } : { kind: "none" };
  });

  const documentStatus = useDocumentReady(
    initial.kind === "holding" && enterReady === undefined
  );

  const status = enterReady ?? documentStatus;

  const phase = resolveEnterPhase(initial, status);

  useEffect(() => {
    entered = true;
  }, []);

  return (
    <div
      {...stylex.props(styles.page, variant === "compact" && styles.compact)}
    >
      {phase.kind === "none"
        ? children
        : // oxlint-disable-next-line react/no-react-children -- each child staggers in on its own, so callers write plain JSX
          Children.toArray(children).map((child, i) => {
            if (phase.kind === "nav") {
              return (
                <div
                  key={i}
                  {...stylex.props(styles.navEnter)}
                  style={{ animationDelay: `${i * NAV_STAGGER_MS}ms` }}
                >
                  {child}
                </div>
              );
            }

            return (
              <EnterItem
                anchored={anchorFirst && i === 0}
                delay={
                  anchorFirst
                    ? i * ANCHORED_STAGGER_MS
                    : ENTER_DELAY_MS + i * STAGGER_MS
                }
                key={i}
                paused={phase.kind === "holding"}
                rowStagger={
                  anchorFirst ? ANCHORED_ROW_STAGGER_MS : ROW_STAGGER_MS
                }
                skipped={phase.kind === "skipped"}
              >
                {child}
              </EnterItem>
            );
          })}
    </div>
  );
}

function EnterItem({
  anchored,
  children,
  delay,
  paused,
  rowStagger,
  skipped,
}: {
  anchored: boolean;
  children: React.ReactNode;
  delay: number;
  paused: boolean;
  rowStagger: number;
  skipped: boolean;
}) {
  const enter = useMemo<EnterState | null>(
    () => (skipped ? null : { delay, paused, rowStagger }),
    [delay, paused, rowStagger, skipped]
  );

  return (
    <EnterContext value={enter}>
      {anchored || enter === null ? (
        <div>{children}</div>
      ) : (
        <div {...stylex.props(styles.enter)} {...enterTiming(enter)}>
          {children}
        </div>
      )}
    </EnterContext>
  );
}

function EnterStagger({
  children,
}: {
  children: React.ReactNode;
}): React.ReactNode {
  const enter = usePageEnter();

  if (enter === null) {
    return children;
  }

  // oxlint-disable-next-line react/no-react-children -- each row cascades in on its own, so callers write plain JSX
  return Children.toArray(children).map((child, i) => (
    <div
      key={i}
      {...stylex.props(styles.rowEnter)}
      {...enterTiming(enter, (i + 1) * enter.rowStagger)}
    >
      {child}
    </div>
  ));
}

function PageHeader({
  children,
  description,
  meta,
  metaEnd,
  title,
}: {
  children?: React.ReactNode;
  description?: React.ReactNode;
  meta?: React.ReactNode;
  /** Sits at the right end of the meta line, wrapping below it when it can't fit. */
  metaEnd?: React.ReactNode;
  title: React.ReactNode;
}) {
  const metaLine =
    meta === undefined ? null : <p {...stylex.props(styles.meta)}>{meta}</p>;

  return (
    <header {...stylex.props(styles.header)}>
      <div {...stylex.props(styles.heading)}>
        <h1 {...stylex.props(styles.title)}>{title}</h1>
        {description === undefined ? null : (
          <p {...stylex.props(styles.description)}>{description}</p>
        )}
        {metaEnd === undefined ? (
          metaLine
        ) : (
          <div {...stylex.props(styles.meta, styles.metaRow)}>
            {metaLine}
            {metaEnd}
          </div>
        )}
      </div>
      {children}
    </header>
  );
}

function Section({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) {
  return (
    <section {...stylex.props(styles.section)}>
      <h2 {...stylex.props(styles.sectionTitle)}>{title}</h2>
      {children}
    </section>
  );
}

export {
  EnterStagger,
  enterTiming,
  hasEntered,
  Page,
  PageHeader,
  Section,
  useDocumentReady,
  usePageEnter,
};

export type { DocumentReady, EnterState };
