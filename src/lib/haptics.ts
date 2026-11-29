interface ClickAudio {
  buffer: AudioBuffer;
  ctx: AudioContext;
  filter: BiquadFilterNode;
}

let clickAudio: ClickAudio | null = null;
let activeSource: AudioScheduledSourceNode | null = null;

function getClickAudio(): ClickAudio | null {
  if (clickAudio) {
    return clickAudio;
  }

  if (typeof AudioContext === "undefined") {
    return null;
  }

  const ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.004, ctx.sampleRate);

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 8;

  const gain = ctx.createGain();
  gain.gain.value = 1;
  filter.connect(gain);
  gain.connect(ctx.destination);

  clickAudio = { buffer, ctx, filter };

  return clickAudio;
}

function startClick(audio: ClickAudio) {
  try {
    activeSource?.stop();
  } catch {
    // Already stopped.
  }

  const data = audio.buffer.getChannelData(0);

  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / 25);
  }

  audio.filter.frequency.value = 4000 * (1 + (Math.random() - 0.5) * 0.3);

  const source = audio.ctx.createBufferSource();
  source.buffer = audio.buffer;
  source.connect(audio.filter);
  source.addEventListener("ended", () => {
    source.disconnect();
  });
  source.start(audio.ctx.currentTime);

  activeSource = source;
}

async function resumeAndPlay(audio: ClickAudio) {
  try {
    await audio.ctx.resume();
  } catch {
    // Haptics are decorative, so a refused resume stays silent.
    return;
  }

  startClick(audio);
}

export function playClick(): void {
  const audio = getClickAudio();

  if (!audio) {
    return;
  }

  if (audio.ctx.state !== "suspended") {
    startClick(audio);

    return;
  }

  void resumeAndPlay(audio);
}

const INTERACTIVE_SELECTOR = "a[href], button:not(:disabled)";

function onClick(event: MouseEvent) {
  if (!event.isTrusted || !(event.target instanceof Element)) {
    return;
  }

  const interactive = event.target.closest(INTERACTIVE_SELECTOR);

  if (
    !interactive ||
    interactive.getAttribute("aria-disabled") === "true" ||
    interactive.closest('[data-haptic="none"]') !== null
  ) {
    return;
  }

  playClick();
}

export function installClickHaptics(target: Document = document): () => void {
  target.addEventListener("click", onClick, { capture: true });

  return () => {
    target.removeEventListener("click", onClick, true);
  };
}
