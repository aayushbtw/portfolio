import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import {
  GithubIcon,
  MailIcon,
  MarkIcon,
  TwitterIcon,
} from "~/components/icons";
import { NowPlaying } from "~/components/now-playing";
import { PageDescription } from "~/components/page-description";
import { PostList, postListItems } from "~/components/post-list";
import { ProjectList } from "~/components/project-list";
import { IconLink } from "~/components/ui/icon-link";
import type { DocumentReady } from "~/components/ui/page";
import {
  enterTiming,
  hasEntered,
  Page,
  PageHeader,
  Section,
  useDocumentReady,
  usePageEnter,
} from "~/components/ui/page";
import { config } from "~/lib/config";
import { useHaptics } from "~/lib/haptics";
import { projects } from "~/lib/projects";
import { seo } from "~/lib/seo";
import { getExplorations } from "~/server/explorations";
import { getWritings } from "~/server/writings";
import { colors, durations, easings, media } from "~/styles/tokens.stylex";

export const Route = createFileRoute("/_app/")({
  loader: async () => {
    const [posts, explorations] = await Promise.all([
      getWritings(),
      getExplorations(),
    ]);

    return {
      explorations: postListItems(explorations).slice(0, 5),
      posts: postListItems(posts).slice(0, 5),
    };
  },
  head: () => seo({ title: config.name, description: config.description }),
  headers: () => ({
    "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
  }),
  component: HomePage,
});

const write = stylex.keyframes({
  from: { filter: "blur(3px)", opacity: 0, transform: "translateX(-6px)" },
});

const rise = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(12px)" },
});

const fade = stylex.keyframes({
  from: { opacity: 0 },
});

const LETTER_MS = 18;

// The bio follows the name's first letters, so the header reads top to bottom.
const BIO_OFFSET_MS = 60;

// Fast loads pad to a brief center beat while slow loads launch at once.
const MIN_HOLD_MS = 280;

const TRAVEL_MS = 620;

const VEIL_FADE_MS = 360;

const VEIL_FADE_DELAY_MS = 140;

const REDUCED_FADE_MS = 220;

// One third of a turn lands the six-spoke mark on its own silhouette.
const TRAVEL_TURN = "rotate(120deg)";

type Opening = "veiled" | "docked" | "settled" | "skipped";

const letters = Array.from(
  new Intl.Segmenter("en", { granularity: "grapheme" }).segment(config.name),
  ({ segment }) => segment
);

const styles = stylex.create({
  veil: {
    display: "grid",
    inset: 0,
    placeItems: "center",
    position: "fixed",
    zIndex: 50,
  },
  backdrop: {
    backgroundColor: colors.background,
    inset: 0,
    position: "absolute",
  },
  heroMark: {
    color: colors.accent,
    fontSize: 32,
    position: "relative",
  },
  hidden: {
    visibility: "hidden",
  },
  bio: {
    animationDuration: durations.enter,
    animationFillMode: "both",
    animationName: { default: rise, [media.reducedMotion]: fade },
    animationTimingFunction: easings.out,
  },
  srOnly: {
    clipPath: "inset(50%)",
    height: 1,
    overflow: "hidden",
    position: "absolute",
    whiteSpace: "nowrap",
    width: 1,
  },
  letter: {
    animationDuration: "400ms",
    animationFillMode: "both",
    animationName: { default: write, [media.reducedMotion]: fade },
    animationTimingFunction: easings.out,
    display: "inline-block",
    whiteSpace: "pre",
  },
  mark: {
    color: colors.accent,
    flexShrink: 0,
    fontSize: 16,
  },
  nowPlaying: {
    insetInlineEnd: 0,
    position: "absolute",
    top: -4,
  },
});

function Title({
  docked,
  markRef,
}: {
  docked: boolean;
  markRef: React.RefObject<SVGSVGElement | null>;
}) {
  const enter = usePageEnter();

  return (
    <>
      {/* Hidden, not removed, so it holds its place and gives the hero mark a target. */}
      <MarkIcon
        data-enter-paused={docked ? undefined : ""}
        ref={markRef}
        {...stylex.props(styles.mark, !docked && styles.hidden)}
      />
      {enter === null ? (
        <span>{config.name}</span>
      ) : (
        <span>
          <span {...stylex.props(styles.srOnly)}>{config.name}</span>
          {letters.map((letter, i) => (
            <span
              aria-hidden="true"
              key={i}
              {...stylex.props(styles.letter)}
              {...enterTiming(enter, i * LETTER_MS)}
            >
              {letter}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

function playOpening({
  backdrop,
  hero,
  onOpening,
  target,
  veil,
}: {
  backdrop: HTMLElement;
  hero: SVGSVGElement;
  onOpening: (opening: Opening) => void;
  target: DOMRect | undefined;
  veil: HTMLElement;
}): (() => void) | undefined {
  if (document.documentElement.dataset.enter === undefined) {
    onOpening("skipped");
    return undefined;
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const from = hero.getBoundingClientRect();

  if (
    reducedMotion.matches ||
    !target ||
    target.bottom < 0 ||
    target.top > window.innerHeight ||
    from.width === 0 ||
    target.width === 0
  ) {
    veil.style.pointerEvents = "none";
    onOpening("docked");

    const fadeOut = veil.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: REDUCED_FADE_MS,
      easing: easings.out,
      fill: "forwards",
    });
    fadeOut.addEventListener("finish", () => {
      onOpening("settled");
    });

    return () => {
      fadeOut.cancel();
    };
  }

  const hold = Math.max(0, MIN_HOLD_MS - performance.now());
  const dx = target.left + target.width / 2 - (from.left + from.width / 2);
  const dy = target.top + target.height / 2 - (from.top + from.height / 2);
  const scale = target.width / from.width;

  const travel = hero.animate(
    [
      { transform: "translate(0px, 0px) scale(1) rotate(0deg)" },
      {
        transform: `translate(${dx}px, ${dy}px) scale(${scale}) ${TRAVEL_TURN}`,
      },
    ],
    {
      delay: hold,
      duration: TRAVEL_MS,
      easing: easings.inOut,
      fill: "forwards",
    }
  );
  const lift = backdrop.animate([{ opacity: 1 }, { opacity: 0 }], {
    delay: hold + VEIL_FADE_DELAY_MS,
    duration: VEIL_FADE_MS,
    easing: easings.out,
    fill: "forwards",
  });

  const controller = new AbortController();
  const { signal } = controller;

  function cleanup() {
    controller.abort();
    travel.cancel();
    lift.cancel();
  }

  function interrupt() {
    cleanup();
    onOpening("settled");
  }

  window.addEventListener("scroll", interrupt, { passive: true, signal });
  window.addEventListener("resize", interrupt, { signal });
  document.addEventListener("focusin", interrupt, { signal });
  reducedMotion.addEventListener(
    "change",
    (event) => {
      if (event.matches) {
        interrupt();
      }
    },
    { signal }
  );
  travel.addEventListener(
    "finish",
    () => {
      controller.abort();
      onOpening("settled");
    },
    { signal }
  );

  return cleanup;
}

function openingEnterReady(opening: Opening): DocumentReady {
  if (opening === "veiled") {
    return "pending";
  }

  if (opening === "skipped") {
    return "skipped";
  }

  return "ready";
}

function useOpening(markRef: React.RefObject<SVGSVGElement | null>) {
  const veilRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<SVGSVGElement>(null);
  const [opening, setOpening] = useState<Opening>(() =>
    hasEntered() ? "settled" : "veiled"
  );
  const ready = useDocumentReady(opening === "veiled");
  const state: Opening =
    opening === "veiled" && ready === "skipped" ? "skipped" : opening;

  useEffect(() => {
    const veil = veilRef.current;
    const backdrop = backdropRef.current;
    const hero = heroRef.current;

    return ready === "ready" && veil && backdrop && hero
      ? playOpening({
          backdrop,
          hero,
          onOpening: setOpening,
          target: markRef.current?.getBoundingClientRect(),
          veil,
        })
      : undefined;
  }, [markRef, ready]);

  const veil =
    state === "settled" || state === "skipped" ? null : (
      <div
        aria-hidden="true"
        data-enter-veil=""
        ref={veilRef}
        {...stylex.props(styles.veil)}
      >
        <div ref={backdropRef} {...stylex.props(styles.backdrop)} />
        <MarkIcon ref={heroRef} {...stylex.props(styles.heroMark)} />
      </div>
    );

  return {
    docked: state !== "veiled",
    enterReady: openingEnterReady(state),
    veil,
  };
}

function Bio({ children }: { children: React.ReactNode }) {
  const enter = usePageEnter();

  if (enter === null) {
    return <PageDescription>{children}</PageDescription>;
  }

  return (
    <div {...stylex.props(styles.bio)} {...enterTiming(enter, BIO_OFFSET_MS)}>
      <PageDescription>{children}</PageDescription>
    </div>
  );
}

function HomePage() {
  const { explorations, posts } = Route.useLoaderData();
  const { trigger } = useHaptics();
  const markRef = useRef<SVGSVGElement>(null);
  const { docked, enterReady, veil } = useOpening(markRef);

  function haptic() {
    trigger("tick");
  }

  return (
    <>
      {veil}
      <Page anchorFirst enter enterReady={enterReady}>
        <PageHeader title={<Title docked={docked} markRef={markRef} />}>
          <Bio>
            <p>{config.description}</p>

            <p>
              Reach me via{" "}
              <IconLink
                href={`mailto:${config.socials.mail}`}
                icon={<MailIcon />}
                onMouseEnter={haptic}
              >
                Mail
              </IconLink>{" "}
              /{" "}
              <IconLink
                external
                href={`https://www.x.com/${config.socials.twitter}`}
                icon={<TwitterIcon />}
                onMouseEnter={haptic}
              >
                X
              </IconLink>
              , or find my work on{" "}
              <IconLink
                external
                href={`https://github.com/${config.socials.github}`}
                icon={<GithubIcon />}
                onMouseEnter={haptic}
              >
                Github
              </IconLink>
              .
            </p>
          </Bio>

          {docked ? <NowPlaying style={styles.nowPlaying} /> : null}
        </PageHeader>

        <Section title="Projects">
          <ProjectList projects={projects} />
        </Section>

        <Section title="Writings">
          <PostList posts={posts} />
        </Section>

        {explorations.length > 0 && (
          <Section title="Explorations">
            <PostList posts={explorations} to="/explorations/$slug" />
          </Section>
        )}
      </Page>
    </>
  );
}
