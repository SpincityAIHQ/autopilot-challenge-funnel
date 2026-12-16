import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import type { TranscriptCue } from "@/lib/academy";
import type { Playhead } from "@/lib/playhead";
import { activeCueIndex, cueWords, findPhrase, wordSeekTime } from "@/lib/speech-timing";

const WINDOW = 800;
const STEP = 400;
const noSubscription = () => () => {};

/**
 * Searchable captions for a recording. Shows the words only: no time codes.
 * With a seekable recording, a phrase or a matching word jumps the player to
 * that occurrence and the phrase being spoken is highlighted as it plays.
 * Source-transcript landmarks are passed without `onSeek` or `playhead`, so
 * they can be read and searched but never played to.
 */
export const LessonTranscript = memo(function LessonTranscript({
  cues,
  playhead,
  onSeek,
  landmarks = false,
}: {
  cues: TranscriptCue[];
  playhead?: Playhead | null;
  /** `reveal` brings the player into view; replaying the phrase stays in place. */
  onSeek?: ((at: number, reveal: boolean) => void) | undefined;
  landmarks?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState(0);
  const [follow, setFollow] = useState(true);
  const list = useRef<HTMLDivElement>(null);
  const touched = useRef(0);
  const lastSpoken = useRef(-1);
  const query = useDeferredValue(search);
  const found = useMemo(() => findPhrase(cues, query), [cues, query]);
  // Only the current phrase index is subscribed to, so a time update that
  // stays inside the same phrase renders nothing.
  const active = useSyncExternalStore(
    playhead ? playhead.subscribe : noSubscription,
    () => (playhead ? activeCueIndex(cues, playhead.get().seconds) : -1),
    () => -1,
  );
  if (active >= 0) lastSpoken.current = active;
  else if (lastSpoken.current >= cues.length) lastSpoken.current = -1;
  useEffect(() => {
    lastSpoken.current = -1;
    setFrom(0);
  }, [cues]);

  const total = found ? found.cues.length : cues.length;
  const start = Math.min(from, Math.max(0, total - 1));
  const shown = useMemo(() => {
    const rows: number[] = [];
    for (let i = start; i < Math.min(total, start + WINDOW); i++) {
      const index = found ? found.cues[i] : i;
      if (index !== undefined) rows.push(index);
    }
    return rows;
  }, [found, start, total]);

  // Keep the spoken phrase in view while following, without taking the list
  // away from someone who is scrolling or searching it.
  useEffect(() => {
    if (!follow || found || active < 0) return;
    if (Date.now() - touched.current < 5000) return;
    if (active < start || active >= start + WINDOW) {
      setFrom(Math.max(0, active - STEP / 2));
      return;
    }
    const box = list.current;
    const row = box?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!box || !row) return;
    const outer = box.getBoundingClientRect();
    const inner = row.getBoundingClientRect();
    if (inner.top < outer.top || inner.bottom > outer.bottom)
      box.scrollTop += inner.top - outer.top - box.clientHeight / 3;
  }, [active, follow, found, start]);

  const seekable = Boolean(onSeek);
  const onClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (!onSeek) return;
      const target = event.target as HTMLElement;
      const word = target.closest<HTMLElement>("[data-at]");
      const row = target.closest<HTMLElement>("[data-index]");
      const at = word ? Number(word.dataset["at"]) : Number.NaN;
      if (Number.isFinite(at)) {
        onSeek(at, true);
        return;
      }
      const cue = row ? cues[Number(row.dataset["index"])] : undefined;
      if (cue) onSeek(cue.start, true);
    },
    [cues, onSeek],
  );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    touched.current = Date.now();
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-index]");
    const next = event.key === "ArrowDown" ? row?.nextElementSibling : row?.previousElementSibling;
    if (next instanceof HTMLElement) {
      event.preventDefault();
      next.focus();
    }
  };
  const touch = () => {
    touched.current = Date.now();
  };
  const replay = active >= 0 ? active : lastSpoken.current;
  const replayCue = replay >= 0 ? cues[replay] : undefined;

  return (
    <details className="academy-transcript">
      <summary>
        Class transcript <span>{landmarks ? "Search the words" : "Search and jump"}</span>
      </summary>
      <div className="academy-transcript-search">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setFrom(0);
          }}
          placeholder="Search a word or phrase…"
          aria-label="Search the transcript"
        />
        {seekable ? (
          <div className="academy-transcript-tools">
            <label className="academy-check">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => {
                  touched.current = 0;
                  setFollow(e.target.checked);
                }}
              />
              Follow the recording
            </label>
            <button
              type="button"
              className="academy-text-button"
              disabled={!replayCue}
              onClick={() => {
                if (replayCue && onSeek) onSeek(replayCue.start, false);
              }}
            >
              Replay this phrase
            </button>
          </div>
        ) : null}
      </div>
      {start > 0 ? (
        <button type="button" className="academy-transcript-more" onClick={() => setFrom(Math.max(0, start - STEP))}>
          Show earlier
        </button>
      ) : null}
      <div
        ref={list}
        className="academy-transcript-list"
        onClick={onClick}
        onKeyDown={onKeyDown}
        onWheel={touch}
        onTouchMove={touch}
        onPointerDown={touch}
      >
        {shown.map((index) => {
          const cue = cues[index];
          return cue ? (
            <Row
              key={index}
              cue={cue}
              index={index}
              active={index === active}
              marks={found?.marks.get(index)}
              seekable={seekable}
            />
          ) : null;
        })}
      </div>
      {start + WINDOW < total ? (
        <button type="button" className="academy-transcript-more" onClick={() => setFrom(start + STEP)}>
          Show later
        </button>
      ) : null}
      <p className="academy-muted academy-transcript-count" aria-live="polite">
        {found
          ? found.count === 0
            ? "No matching words in this transcript."
            : `${found.count} ${found.count === 1 ? "match" : "matches"}${seekable ? ". Tap one to jump there." : "."}`
          : total > WINDOW
            ? `Showing part of a long transcript. Search, or use Show ${start > 0 ? "earlier and later" : "later"}.`
            : ""}
      </p>
    </details>
  );
});

const Row = memo(function Row({
  cue,
  index,
  active,
  marks,
  seekable,
}: {
  cue: TranscriptCue;
  index: number;
  active: boolean;
  marks: Map<number, number> | undefined;
  seekable: boolean;
}) {
  const timed = seekable && Boolean(cue.words);
  const body =
    marks || timed
      ? cueWords(cue.text).map((word, at) => {
          const hit = marks?.get(at);
          const space = at ? " " : "";
          if (hit !== undefined)
            return (
              <span key={at}>
                {space}
                <mark data-at={seekable ? hit : undefined}>{word}</mark>
              </span>
            );
          return timed ? (
            <span key={at}>
              {space}
              <span data-at={wordSeekTime(cue, at)}>{word}</span>
            </span>
          ) : (
            space + word
          );
        })
      : cue.text;
  return seekable ? (
    <button
      type="button"
      data-index={index}
      data-active={active || undefined}
      aria-current={active ? "true" : undefined}
    >
      {body}
    </button>
  ) : (
    <p data-index={index} data-active={active || undefined}>
      {body}
    </p>
  );
});
