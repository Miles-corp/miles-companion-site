import { getLenis } from "./film";

/**
 * Visite guidée du récit MILES.
 *
 * Le défilement n'est pas linéaire : chaque étape accélère, croisière à
 * vitesse lisible, puis ralentit avant de marquer une courte pause sur les
 * entrées de chapitre et les temps forts du film 3D. L'utilisateur garde la
 * main : molette, toucher, clavier ou clic ailleurs interrompent la visite.
 */
interface GuidedOptions {
  onEnd?: () => void;
}

export interface GuidedRun {
  stop: () => void;
}

interface Stop {
  y: number;
  duration: number;
  hold: number;
}

const SECTION_IDS = ["deux-idees", "createurs", "miles-box", "ecosysteme", "ensemble"];
const TRIGGER_SELECTOR = 'a[href="#recit"]';

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function scrollToY(y: number): void {
  const lenis = getLenis();
  if (lenis) {
    lenis.scrollTo(y, { immediate: true, force: true });
  } else {
    window.scrollTo(0, y);
  }
}

function buildStops(): Stop[] {
  const stops: Stop[] = [];
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const header = document.querySelector<HTMLElement>(".mp-top");
  const headerOffset = (header?.offsetHeight ?? 68) + 18;
  const clampY = (value: number) => Math.min(maxScroll, Math.max(0, value));
  const topOf = (el: Element, offset = headerOffset) =>
    clampY(el.getBoundingClientRect().top + window.scrollY - offset);
  let cursor = window.scrollY;

  const push = (target: number, speed: number, min: number, max: number, hold: number) => {
    const y = clampY(target);
    if (Math.abs(y - cursor) < 24) return;
    const distance = Math.abs(y - cursor);
    stops.push({
      y,
      duration: Math.min(max, Math.max(min, distance / speed)),
      hold,
    });
    cursor = y;
  };

  const film = document.querySelector<HTMLElement>("#miles-box .mp-boxfilm");
  const filmIsScroll = film?.dataset.filmMode === "scroll";
  const sticky = film?.querySelector<HTMLElement>(".mp-boxfilm-sticky");
  const filmScrollable = film
    ? Math.max(0, film.offsetHeight - (sticky?.offsetHeight ?? window.innerHeight))
    : 0;

  for (const id of SECTION_IDS) {
    const section = document.getElementById(id);
    if (!section) continue;
    const isMainSection = id === "deux-idees" || id === "createurs" || id === "miles-box" || id === "ecosysteme" || id === "ensemble";
    push(topOf(section), 430, 1.6, 4.4, isMainSection ? 1250 : 850);

    if (id === "miles-box" && film && filmIsScroll && filmScrollable > 0) {
      const filmTop = film.getBoundingClientRect().top + window.scrollY;
      // Traversée lente du film : chaque tiers du boîtier est vu posément.
      for (const fraction of [0.16, 0.42, 0.68, 0.9]) {
        const target = filmTop + filmScrollable * fraction;
        push(target, 170, 1.9, 3.1, 950);
      }
    }

    if (id === "miles-box") {
      const subheads = Array.from(section.querySelectorAll<HTMLElement>(".mp-subhead"));
      for (const heading of subheads) {
        push(topOf(heading, headerOffset + 8), 420, 1.4, 3.2, 1050);
      }
    }

    if (id === "ensemble") {
      const actionList = section.querySelector<HTMLElement>(".mp-actions--start");
      if (actionList) {
        push(topOf(actionList, headerOffset + 20), 430, 1.2, 2.6, 1100);
      }
    }
  }
  return stops;
}

export function startGuidedStory({ onEnd }: GuidedOptions = {}): GuidedRun {
  const lenis = getLenis();
  let raf = 0;
  let holdTimer = 0;
  let stopped = false;
  let currentStep = 0;
  let legStart = 0;
  let legFrom = 0;
  const stops = buildStops();

  const finish = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    if (holdTimer) window.clearTimeout(holdTimer);
    window.removeEventListener("wheel", onUserInput);
    window.removeEventListener("touchstart", onUserInput);
    window.removeEventListener("pointerdown", onUserInput);
    window.removeEventListener("keydown", onKeyCancel);
    lenis?.start();
    onEnd?.();
  };

  const onUserInput = (event: Event) => {
    const target = event.target as Element | null;
    if (target?.closest?.(TRIGGER_SELECTOR)) return;
    finish();
  };

  const onKeyCancel = (event: KeyboardEvent) => {
    if (["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
    const target = event.target as Element | null;
    if (event.key === "Enter" && target?.closest?.(TRIGGER_SELECTOR)) return;
    finish();
  };

  const runLeg = (now: number) => {
    if (stopped) return;
    const stop = stops[currentStep];
    if (!stop) {
      finish();
      return;
    }
    if (!legStart) {
      legStart = now;
      legFrom = window.scrollY;
    }
    const progress = Math.min(1, (now - legStart) / (stop.duration * 1000));
    const eased = easeInOutCubic(progress);
    scrollToY(legFrom + (stop.y - legFrom) * eased);
    if (progress < 1) {
      raf = requestAnimationFrame(runLeg);
      return;
    }
    if (stop.hold > 0) {
      holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        if (stopped) return;
        currentStep += 1;
        legStart = 0;
        raf = requestAnimationFrame(runLeg);
      }, stop.hold);
    } else {
      currentStep += 1;
      legStart = 0;
      raf = requestAnimationFrame(runLeg);
    }
  };

  lenis?.stop();
  window.addEventListener("wheel", onUserInput);
  window.addEventListener("touchstart", onUserInput);
  window.addEventListener("pointerdown", onUserInput);
  window.addEventListener("keydown", onKeyCancel);
  raf = requestAnimationFrame(runLeg);

  return { stop: finish };
}
