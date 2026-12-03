import { encodeBase64 } from 'https://deno.land/std@0.224.0/encoding/base64.ts';
import { corsHeaders, json } from '../_shared/cors.ts';
import { scoreAndPersistDay } from '../_shared/day-loader.ts';
import { evaluateWithGemini } from '../_shared/gemini.ts';
import { ACTIVE_VERSION } from '../_shared/scoring/index.ts';
import { getServiceClient, requireUser } from '../_shared/supabase.ts';

interface ProofInput {
  kind: 'single' | 'before' | 'after';
  storagePath: string;
  phash: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const service = getServiceClient();
    const user = await requireUser(req, service);
    const body = await req.json();

    const taskId = String(body.taskId ?? '');
    const completion = Math.min(1, Math.max(0, Number(body.completion ?? 1)));
    const manualMinutes = body.manualMinutes != null ? Number(body.manualMinutes) : null;
    const notes = String(body.notes ?? '');
    const challengeCode = String(body.challengeCode ?? '');
    const proofs: ProofInput[] = Array.isArray(body.proofs) ? body.proofs : [];

    if (!taskId) return json({ error: 'taskId is required' }, 400);

    const { data: task, error: taskErr } = await service
      .from('tasks')
      .select('*, task_catalog(description)')
      .eq('id', taskId)
      .eq('user_id', user.id)
      .single();
    if (taskErr || !task) return json({ error: 'Task not found' }, 404);

    // 1. Insert or update submission
    const nowIso = new Date().toISOString();
    const { data: sub, error: subErr } = await service
      .from('submissions')
      .upsert(
        {
          task_id: taskId,
          user_id: user.id,
          completion,
          manual_minutes: manualMinutes,
          notes,
          challenge_code: challengeCode,
          completed_at: nowIso,
        },
        { onConflict: 'task_id' },
      )
      .select('*')
      .single();
    if (subErr || !sub) throw subErr ?? new Error('Failed to create submission');

    // 2. Anti-cheat: check perceptual hash duplicates before recording proofs
    let duplicateHashDetected = false;
    const imagesForAi: Array<{ kind: 'single' | 'before' | 'after'; mimeType: string; base64: string }> = [];

    for (const p of proofs) {
      if (p.phash) {
        const { data: dupes } = await service
          .from('proofs')
          .select('id, submission_id')
          .eq('phash', p.phash)
          .neq('submission_id', sub.id)
          .limit(1);
        if (dupes && dupes.length > 0) duplicateHashDetected = true;
      }

      await service.from('proofs').insert({
        submission_id: sub.id,
        user_id: user.id,
        kind: p.kind,
        storage_path: p.storagePath,
        phash: p.phash,
      });

      const { data: blob } = await service.storage.from('proofs').download(p.storagePath);
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        imagesForAi.push({
          kind: p.kind,
          mimeType: blob.type || 'image/jpeg',
          base64: encodeBase64(bytes),
        });
      }
    }

    // 3. Evaluate with Gemini Flash
    const ai = await evaluateWithGemini({
      taskTitle: task.title,
      taskDescription: (task.task_catalog as { description?: string } | null)?.description,
      ranked: Boolean(task.ranked),
      existingStars: Number(task.stars),
      estimatedMinutes: Number(task.estimated_minutes),
      completion,
      notes,
      challengeCode,
      proofType: task.proof_type,
      images: imagesForAi,
    });

    const effectiveProofAccepted = ai.proofAccepted && !duplicateHashDetected;
    const effectiveSuspicion = duplicateHashDetected ? Math.max(ai.suspicionScore, 0.95) : ai.suspicionScore;

    await service.from('ai_evaluations').insert({
      submission_id: sub.id,
      model: ai.model,
      prompt_version: 'v1',
      stars_estimate: ai.starsEstimate,
      quality: ai.quality,
      proof_accepted: effectiveProofAccepted,
      code_verified: ai.codeVerified,
      suspicion_score: effectiveSuspicion,
      reasoning: duplicateHashDetected ? `Duplicate proof image hash detected. ${ai.reasoning}` : ai.reasoning,
      raw_json: ai.raw,
    });

    // 4. Create anti-cheat flag if needed
    if (duplicateHashDetected || effectiveSuspicion >= 0.7) {
      await service.from('flags').insert({
        user_id: user.id,
        submission_id: sub.id,
        reason: duplicateHashDetected ? 'Duplicate photo hash reused' : 'High AI suspicion score',
        severity: duplicateHashDetected || effectiveSuspicion >= 0.85 ? 'high' : 'medium',
        details: { suspicion: effectiveSuspicion, reasoning: ai.reasoning, duplicateHashDetected },
      });
    }

    // 5. Update task status + stop any running timer
    await service
      .from('tasks')
      .update({ status: completion >= 0.4 ? 'completed' : 'skipped' })
      .eq('id', taskId);

    // 6. Score the day map on the server using the active PP version
    const { result } = await scoreAndPersistDay(service, task.day_map_id, ACTIVE_VERSION);
    const taskResult = result.tasks.find((t) => t.id === taskId) ?? null;

    // 7. Free-tier storage optimization: remove verified proof blobs while retaining hash + verdict
    if (effectiveProofAccepted && effectiveSuspicion < 0.4 && proofs.length > 0) {
      await service.storage.from('proofs').remove(proofs.map((p) => p.storagePath));
      await service.from('proofs').update({ deleted_after_verify: true }).eq('submission_id', sub.id);
    }

    return json({
      submissionId: sub.id,
      evaluation: {
        starsEstimate: ai.starsEstimate,
        quality: ai.quality,
        proofAccepted: effectiveProofAccepted,
        codeVerified: ai.codeVerified,
        suspicionScore: effectiveSuspicion,
        reasoning: ai.reasoning,
        duplicateHashDetected,
      },
      taskResult,
      dayPreview: {
        pp: result.pp,
        score: result.score,
        maxCombo: result.maxCombo,
        possibleCombo: result.possibleCombo,
        comboBreaks: result.comboBreaks,
      },
    });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
