import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, ClipboardPaste, RefreshCw, ShieldCheck, Video, X } from 'lucide-react';
import { useArise } from '../lib/context';
import { generateChallengeCode, processProofFile } from '../lib/imageProof';
import type { AiVerdict, DayTask, ProofRecord } from '../lib/types';
import { JudgementPill, StarPill } from './RankBadge';

interface Props {
  task: DayTask;
  onClose: () => void;
}

export function TaskCompletionModal({ task, onClose }: Props) {
  const { submitTask } = useArise();
  const initialPct = useMemo(() => {
    if (task.submission) return Math.round(task.submission.completion * 100);
    if (task.completedChunks > 0) return Math.round((task.completedChunks / task.chunks) * 100);
    return 100;
  }, [task]);

  const [completionPct, setCompletionPct] = useState(initialPct);
  const [manualMinutes, setManualMinutes] = useState(task.submission?.manualMinutes ?? task.estimatedMinutes);
  const [notes, setNotes] = useState(task.submission?.notes ?? '');
  const [challengeCode, setChallengeCode] = useState(
    () => task.submission?.challengeCode || generateChallengeCode(),
  );
  const [proofs, setProofs] = useState<Array<ProofRecord & { blob?: Blob; sizeKb?: number }>>(
    () => task.submission?.proofs ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const [verdict, setVerdict] = useState<AiVerdict | null>(null);
  const [earned, setEarned] = useState<{
    pp: number;
    score: number;
    judgement: 'perfect' | 'good' | 'meh' | 'skipped';
    factors: Record<string, number>;
  } | null>(null);

  // Live webcam state
  const [cameraTarget, setCameraTarget] = useState<'single' | 'before' | 'after' | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const trackedMinutes = useMemo(() => {
    const ms =
      task.intervals.reduce((s, i) => s + (i.end - i.start), 0) +
      (task.activeStart != null ? openedAt - task.activeStart : 0);
    return Math.round(ms / 60_000);
  }, [task, openedAt]);

  const isLive = task.intervals.length > 0 || task.activeStart != null;

  function stopStream() {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCameraTarget(null);
  }

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  // Support Ctrl+V clipboard image paste inside the modal
  useEffect(() => {
    async function onPaste(e: ClipboardEvent) {
      if (task.proofType === 'none') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          const processed = await processProofFile(file);
          const targetKind: 'single' | 'before' | 'after' =
            task.proofType === 'before_after'
              ? proofs.some((p) => p.kind === 'before')
                ? 'after'
                : 'before'
              : 'single';
          setProofs((prev) => [
            ...prev.filter((p) => p.kind !== targetKind),
            {
              kind: targetKind,
              phash: processed.phash,
              previewDataUrl: processed.dataUrl,
              blob: processed.blob,
              sizeKb: processed.sizeKb,
            },
          ]);
          break;
        }
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [task.proofType, proofs]);

  async function openWebcam(kind: 'single' | 'before' | 'after') {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
      streamRef.current = stream;
      setCameraTarget(kind);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Webcam unavailable or permission denied. Upload a photo or paste with Ctrl+V instead.');
    }
  }

  async function captureWebcamFrame() {
    if (!videoRef.current || !cameraTarget) return;
    const v = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 640;
    canvas.height = v.videoHeight || 480;
    const c = canvas.getContext('2d');
    if (!c) return;
    c.drawImage(v, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
    if (!blob) return;
    const file = new File([blob], `webcam-${cameraTarget}.jpg`, { type: 'image/jpeg' });
    const processed = await processProofFile(file);
    const target = cameraTarget;
    stopStream();
    setProofs((prev) => [
      ...prev.filter((p) => p.kind !== target),
      {
        kind: target,
        phash: processed.phash,
        previewDataUrl: processed.dataUrl,
        blob: processed.blob,
        sizeKb: processed.sizeKb,
      },
    ]);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>, kind: 'single' | 'before' | 'after') {
    const file = e.target.files?.[0];
    if (!file) return;
    const processed = await processProofFile(file);
    setProofs((prev) => [
      ...prev.filter((p) => p.kind !== kind),
      { kind, phash: processed.phash, previewDataUrl: processed.dataUrl, blob: processed.blob, sizeKb: processed.sizeKb },
    ]);
  }

  async function handleSubmit() {
    setBusy(true);
    try {
      const { verdict: v, dayPreview } = await submitTask({
        taskId: task.id,
        completion: completionPct / 100,
        manualMinutes: isLive ? undefined : manualMinutes,
        notes,
        challengeCode,
        proofs,
      });
      setVerdict(v);
      const tr = dayPreview.tasks.find((t) => t.id === task.id);
      if (tr) setEarned({ pp: tr.pp, score: tr.score, judgement: tr.judgement, factors: tr.factors });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-task-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
    >
      <div className="focal-stage max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#1a2640] pb-4">
          <div>
            <h2 id="modal-task-title" className="font-display text-xl font-bold text-slate-100">
              {task.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <StarPill stars={task.stars} />
              <span className="rounded border border-[#1a2640] bg-[#0c1220] px-2 py-0.5 font-medium text-slate-300">
                {task.ranked ? 'Ranked' : 'Custom'} ({task.origin})
              </span>
              <span className="font-mono">
                {isLive ? `${trackedMinutes} min tracked` : 'Logged without timer'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Close dialog"
            className="rounded-md p-1 text-slate-400 hover:bg-[#111a2e] hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {verdict && earned ? (
          <div className="mt-5 space-y-4">
            <div
              className={`rounded-lg border p-4 ${
                verdict.duplicateHashDetected
                  ? 'border-rose-500/60 bg-rose-950/35'
                  : verdict.proofAccepted
                    ? 'border-emerald-500/50 bg-emerald-950/30'
                    : 'border-amber-500/50 bg-amber-950/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  {verdict.duplicateHashDetected ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-rose-400" /> Sent to anti-cheat review
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4 text-emerald-400" /> Verification complete
                    </>
                  )}
                </span>
                <JudgementPill judgement={earned.judgement} />
              </div>
              <p className="mt-2 text-sm text-slate-200">{verdict.reasoning}</p>
              <div className="mt-3 flex flex-wrap gap-4 font-mono text-xs text-slate-400">
                <span>Arbiter: {verdict.model}</span>
                <span>Quality: {Math.round(verdict.quality * 100)}%</span>
                <span>Suspicion: {Math.round(verdict.suspicionScore * 100)}%</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="chamber-surface rounded-lg p-3.5">
                <div className="text-xs text-slate-400">Performance earned</div>
                <div className="font-display mt-1 text-2xl font-bold tabular-nums text-sky-300">
                  +{earned.pp.toFixed(1)} PP
                </div>
              </div>
              <div className="chamber-surface rounded-lg p-3.5">
                <div className="text-xs text-slate-400">Score earned</div>
                <div className="font-display mt-1 text-2xl font-bold tabular-nums text-indigo-300">
                  +{earned.score.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="chamber-surface rounded-lg p-3.5">
              <div className="text-xs font-medium text-slate-400">Multiplier breakdown</div>
              <div className="mt-2 flex flex-wrap gap-2 font-mono text-xs">
                {Object.entries(earned.factors).map(([k, v]) => (
                  <span key={k} className="rounded bg-[#111a2e] px-2 py-1 text-slate-300">
                    {k}: <strong className="text-sky-300">{v}</strong>
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <CheckCircle2 className="h-4 w-4" /> Back to Day Map
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* Completion slider */}
            <div>
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="completion-range" className="font-medium text-slate-200">
                  Task completion
                </label>
                <span className="font-mono font-bold text-sky-300">{completionPct}%</span>
              </div>
              <input
                id="completion-range"
                type="range"
                min={0}
                max={100}
                step={5}
                value={completionPct}
                onChange={(e) => setCompletionPct(Number(e.target.value))}
                className="mt-2 w-full accent-sky-400"
              />
              <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500">
                <span>0% Skipped (combo safe)</span>
                <span>40% Meh</span>
                <span>70% Good</span>
                <span>95%+ Perfect</span>
              </div>
            </div>

            {!isLive && (
              <div>
                <label htmlFor="manual-mins" className="block text-sm font-medium text-slate-200">
                  Minutes spent
                </label>
                <input
                  id="manual-mins"
                  type="number"
                  min={1}
                  max={480}
                  value={manualMinutes}
                  onChange={(e) => setManualMinutes(Number(e.target.value))}
                  className="mt-1.5 w-32 rounded-md border border-[#1a2640] bg-[#0c1220] px-3 py-1.5 font-mono text-sm text-slate-100"
                />
                <p className="mt-1 text-xs text-amber-300/85">
                  Tasks logged without the live timer receive {task.origin === 'sudden' ? '0.5×' : '0.8×'} PP and do not cover idle gaps.
                </p>
              </div>
            )}

            {/* Proof capture */}
            {task.proofType !== 'none' && (
              <div className="chamber-surface rounded-lg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">Photo proof &amp; challenge code</div>
                    <p className="text-xs text-slate-400">
                      {task.proofInstructions ?? 'Write this code on paper so it appears in your photo.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-sky-400/50 bg-[#060911] px-3 py-1 font-mono text-base font-bold tracking-widest text-sky-200">
                      {challengeCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChallengeCode(generateChallengeCode())}
                      title="Generate new challenge code"
                      className="rounded border border-[#1a2640] p-1.5 text-slate-400 hover:border-sky-400/50 hover:text-sky-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live webcam preview when open */}
                {cameraTarget && (
                  <div className="mt-3 overflow-hidden rounded-lg border border-sky-400/50 bg-black">
                    <div className="relative">
                      <video ref={videoRef} muted playsInline className="h-48 w-full object-cover" />
                      <span className="absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 font-mono text-xs text-sky-200">
                        Hold code {challengeCode} in frame
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-2 bg-[#0c1220] px-3 py-2">
                      <button
                        type="button"
                        onClick={stopStream}
                        className="rounded px-3 py-1 text-xs text-slate-400 hover:text-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={captureWebcamFrame}
                        className="rounded bg-sky-400 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                      >
                        Snap {cameraTarget} photo
                      </button>
                    </div>
                  </div>
                )}

                {cameraError && <p className="mt-2 text-xs text-amber-300">{cameraError}</p>}

                <div className={`mt-3 grid gap-3 ${task.proofType === 'before_after' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {(task.proofType === 'before_after' ? (['before', 'after'] as const) : (['single'] as const)).map(
                    (kind) => {
                      const existing = proofs.find((p) => p.kind === kind);
                      return (
                        <div key={kind} className="rounded-lg border border-dashed border-[#26385e] bg-[#080d18] p-3">
                          {existing?.previewDataUrl ? (
                            <div>
                              <img
                                src={existing.previewDataUrl}
                                alt={`${kind} proof`}
                                className="h-28 w-full rounded object-cover"
                              />
                              <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-emerald-300">
                                <span className="capitalize">
                                  {kind} ({existing.sizeKb ?? '–'} KB)
                                </span>
                                <span>#{existing.phash.slice(0, 8)}</span>
                              </div>
                            </div>
                          ) : (
                            <div className="py-2 text-center">
                              <Camera className="mx-auto h-5 w-5 text-sky-400" />
                              <div className="mt-1 text-xs font-medium text-slate-200">
                                {kind === 'single' ? 'Proof photo' : `${kind.charAt(0).toUpperCase() + kind.slice(1)} photo`}
                              </div>
                            </div>
                          )}

                          <div className="mt-2.5 flex items-center justify-center gap-2">
                            <label className="cursor-pointer rounded border border-[#1a2640] bg-[#111a2e] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-sky-400/50">
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleFile(e, kind)}
                              />
                              {existing ? 'Replace file' : 'Choose file'}
                            </label>
                            <button
                              type="button"
                              onClick={() => openWebcam(kind)}
                              className="flex items-center gap-1 rounded border border-[#1a2640] bg-[#111a2e] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-sky-400/50"
                            >
                              <Video className="h-3 w-3 text-sky-400" /> Webcam
                            </button>
                          </div>
                        </div>
                      );
                    },
                  )}
                </div>

                <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <ClipboardPaste className="h-3.5 w-3.5" /> Tip: Press <kbd className="rounded border border-slate-700 px-1 font-mono">Ctrl+V</kbd> anywhere in this window to paste a screenshot.
                </p>
              </div>
            )}

            <div>
              <label htmlFor="task-notes" className="block text-sm font-medium text-slate-200">
                Notes (optional)
              </label>
              <textarea
                id="task-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="What did you finish? Any context for the AI arbiter..."
                className="mt-1.5 w-full rounded-md border border-[#1a2640] bg-[#0c1220] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                }}
                className="rounded-md border border-[#1a2640] px-4 py-2 text-sm text-slate-300 hover:bg-[#111a2e]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSubmit}
                className="rounded-md bg-sky-400 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
              >
                {busy ? 'Evaluating...' : 'Record completion'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
