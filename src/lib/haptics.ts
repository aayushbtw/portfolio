const CLICK_DURATION_S = 0.004;

// Time-based decay keeps clicks consistent across 44.1kHz, 48kHz, and 96kHz devices.
const CLICK_DECAY_S = 25 / 48_000;
const CLICK_FILTER_Q = 8;
const CLICK_CENTER_HZ = 4000;
const CLICK_JITTER = 0.3;
const BUFFER_POOL_SIZE = 4;
const INTERACTIVE_SELECTOR = "a[href], button";

interface ClickEngine {
  activeSource: AudioBufferSourceNode | null;
  buffers: readonly AudioBuffer[];
  clickId: number;
  ctx: AudioContext;
  filter: BiquadFilterNode;
  nextBuffer: number;
}

let engine: ClickEngine | null = null;

function createClickBuffers(ctx: AudioContext): readonly AudioBuffer[] {
  const frameCount = Math.max(1, Math.round(ctx.sampleRate * CLICK_DURATION_S));
  const decaySamples = ctx.sampleRate * CLICK_DECAY_S;
  const buffers: AudioBuffer[] = [];

  for (let b = 0; b < BUFFER_POOL_SIZE; b += 1) {
    const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < frameCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / decaySamples);
    }

    buffers.push(buffer);
  }

  return buffers;
}

function getEngine(): ClickEngine | null {
  if (engine && engine.ctx.state !== "closed") {
    return engine;
  }

  engine = null;

  if (typeof AudioContext === "undefined") {
    return null;
  }

  try {
    const ctx = new AudioContext();
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = CLICK_FILTER_Q;
    filter.connect(ctx.destination);

    engine = {
      activeSource: null,
      buffers: createClickBuffers(ctx),
      clickId: 0,
      ctx,
      filter,
      nextBuffer: 0,
    };

    return engine;
  } catch {
    return null;
  }
}

function startClick(current: ClickEngine) {
  current.activeSource?.stop();

  const buffer = current.buffers[current.nextBuffer];
  current.nextBuffer = (current.nextBuffer + 1) % current.buffers.length;

  const now = current.ctx.currentTime;
  const centerHz = CLICK_CENTER_HZ * (1 + (Math.random() - 0.5) * CLICK_JITTER);
  current.filter.frequency.cancelScheduledValues(0);
  current.filter.frequency.setValueAtTime(centerHz, now);

  const source = current.ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(current.filter);
  source.addEventListener("ended", () => {
    source.disconnect();

    if (current.activeSource === source) {
      current.activeSource = null;
    }
  });
  source.start(now);

  current.activeSource = source;
}

async function resumeAndPlay(
  current: ClickEngine,
  clickId: number
): Promise<void> {
  try {
    await current.ctx.resume();
  } catch {
    return;
  }

  if (current.clickId === clickId && current.ctx.state === "running") {
    startClick(current);
  }
}

export function playClick(): void {
  const current = getEngine();

  if (!current) {
    return;
  }

  current.clickId += 1;

  if (current.ctx.state === "running") {
    startClick(current);

    return;
  }

  // A blocked resume can stay pending until a later gesture retries it.
  void resumeAndPlay(current, current.clickId);
}

function getInteractiveTarget(target: EventTarget | null): Element | null {
  let element: Element | null = null;

  if (target instanceof Element) {
    element = target;
  } else if (target instanceof Node) {
    element = target.parentElement;
  }

  if (!element) {
    return null;
  }

  const interactive = element.closest(INTERACTIVE_SELECTOR);

  if (
    !interactive ||
    interactive.matches(":disabled") ||
    element.closest('[aria-disabled="true"], [data-haptic="none"]')
  ) {
    return null;
  }

  return interactive;
}

function onClick(event: MouseEvent) {
  if (!event.isTrusted || event.defaultPrevented) {
    return;
  }

  const interactive = getInteractiveTarget(event.target);

  if (
    !interactive ||
    (event.type === "auxclick" &&
      (event.button !== 1 || !interactive.matches("a[href]")))
  ) {
    return;
  }

  playClick();
}

export function installClickHaptics(target: Document = document): () => void {
  target.addEventListener("click", onClick, { capture: true });
  target.addEventListener("auxclick", onClick, { capture: true });

  return () => {
    target.removeEventListener("click", onClick, { capture: true });
    target.removeEventListener("auxclick", onClick, { capture: true });
  };
}
