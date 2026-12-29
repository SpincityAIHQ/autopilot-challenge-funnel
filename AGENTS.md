<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Written Accelerator lessons: private notes come only from server-only `ACADEMY_STUDY_<KEY>` settings via `src/lib/academy-study.server.ts`; a study setting is never media, so `connected` stays recordings-only and `study` lists written slots. Why: notes and video identities must stay out of the repo, client code and public catalogue.
- Speech timing: playback captions use `parseSpeechCues` (raw cue boundaries, real inline word times only) and reach the client only via the authorized lesson payload; the live player position lives in the `playhead` store, never React state; the tutor accepts only `{position, mediaVersion}` and resolves words server-side through `verifiedPosition`/`spokenMoment`; `source_landmarks` is never seekable. Why: exact, version-bound jumps without client-supplied transcript, watch credit or classroom re-renders.
- Summit offers are sold through Lovable Payments: the browser reads the platform-provisioned client token and resolves the app's own human-readable price IDs through the connector gateway, the webhook lives at `/api/public/payments/webhook` with per-environment secrets, and access is granted only from a provider API readback handed to `academy_reconcile_order`. Why: the app holds no provider keys of its own, and test money must never open paid access.
