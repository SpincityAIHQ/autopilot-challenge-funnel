import { playerMoment, type PlayerMoment } from "./speech-timing";

/**
 * The live position of the lesson player, kept outside React state so a time
 * update re-renders only the parts that subscribe to it (the transcript's
 * current phrase), never the whole classroom.
 */
export type PlayheadState = { seconds: number | null; paused: boolean };
export type Playhead = {
  get: () => PlayheadState;
  set: (seconds: number, paused?: boolean) => void;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
};
export function createPlayhead(): Playhead {
  let state: PlayheadState = { seconds: null, paused: true };
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    get: () => state,
    set(seconds, paused) {
      if (!Number.isFinite(seconds) || seconds < 0) return;
      const next = paused ?? state.paused;
      if (state.seconds === seconds && state.paused === next) return;
      state = { seconds, paused: next };
      emit();
    },
    reset() {
      if (state.seconds === null && state.paused) return;
      state = { seconds: null, paused: true };
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The lesson open on screen, so the floating guide can default to it. */
export type LessonFocus = { lessonId: string; mediaVersion: string | null; playhead: Playhead | null };
let focus: LessonFocus | null = null;
const focusListeners = new Set<() => void>();
export function getLessonFocus() {
  return focus;
}
export function setLessonFocus(next: LessonFocus | null) {
  focus = next;
  focusListeners.forEach((listener) => listener());
}
/** Clear only when the leaving lesson is still the one in focus. */
export function clearLessonFocus(lessonId: string) {
  if (focus?.lessonId === lessonId) setLessonFocus(null);
}
export function subscribeLessonFocus(listener: () => void) {
  focusListeners.add(listener);
  return () => {
    focusListeners.delete(listener);
  };
}
/** The current player moment for a tutor question about `lessonId`, if that lesson is open. */
export function focusMoment(lessonId: string): PlayerMoment | undefined {
  if (!focus || focus.lessonId !== lessonId || !focus.playhead) return undefined;
  return playerMoment(focus.playhead.get().seconds, focus.mediaVersion);
}
