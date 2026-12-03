import { corsHeaders, json } from '../_shared/cors.ts';
import { recomputePlayerAndLeaderboard, scoreAndPersistDay } from '../_shared/day-loader.ts';
import { ACTIVE_VERSION } from '../_shared/scoring/index.ts';
import { getServiceClient, requireUser } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const service = getServiceClient();
    const user = await requireUser(req, service);

    const { data: profile } = await service.from('profiles').select('role').eq('id', user.id).single();
    if (profile?.role !== 'admin') return json({ error: 'Admin access required' }, 403);

    const body = await req.json();
    const action = String(body.action ?? '');

    if (action === 'resolve_flag') {
      const flagId = String(body.flagId ?? '');
      const decision = String(body.decision ?? 'dismissed') as 'dismissed' | 'penalized' | 'voided';
      const trustDelta = Number(body.trustDelta ?? (decision === 'penalized' ? -0.15 : decision === 'voided' ? -0.3 : 0));
      const notes = String(body.notes ?? '');

      const { data: flag } = await service.from('flags').select('*').eq('id', flagId).single();
      if (!flag) return json({ error: 'Flag not found' }, 404);

      await service.from('flags').update({ status: decision }).eq('id', flagId);
      await service.from('admin_reviews').insert({
        flag_id: flagId,
        admin_id: user.id,
        decision,
        trust_delta: trustDelta,
        notes,
      });

      if (trustDelta !== 0) {
        const { data: target } = await service.from('profiles').select('trust_score').eq('id', flag.user_id).single();
        const nextTrust = Math.min(1, Math.max(0, Number(target?.trust_score ?? 1) + trustDelta));
        await service.from('profiles').update({ trust_score: nextTrust }).eq('id', flag.user_id);
      }

      if (decision === 'voided' && flag.submission_id) {
        await service.from('submissions').update({ completion: 0 }).eq('id', flag.submission_id);
        const { data: sub } = await service
          .from('submissions')
          .select('tasks!inner(day_map_id)')
          .eq('id', flag.submission_id)
          .single();
        const dayMapId = (sub?.tasks as { day_map_id?: string } | undefined)?.day_map_id;
        if (dayMapId) {
          await scoreAndPersistDay(service, dayMapId, ACTIVE_VERSION);
          await recomputePlayerAndLeaderboard(service, flag.user_id, ACTIVE_VERSION);
        }
      }

      return json({ ok: true, flagId, decision });
    }

    if (action === 'promote_task') {
      const { slug, title, description, category, stars, estimatedMinutes, defaultChunks, skillWeights, proofType, proofInstructions } = body;
      const { data, error } = await service
        .from('task_catalog')
        .upsert(
          {
            slug: String(slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
            title: String(title),
            description: String(description ?? ''),
            category: String(category ?? 'Community'),
            stars: Number(stars ?? 3.5),
            estimated_minutes: Number(estimatedMinutes ?? 30),
            default_chunks: Number(defaultChunks ?? 1),
            skill_weights: skillWeights ?? { mental: 1 },
            proof_type: proofType ?? 'photo',
            proof_instructions: String(proofInstructions ?? 'Include challenge code in photo.'),
            created_by: user.id,
            is_active: true,
          },
          { onConflict: 'slug' },
        )
        .select('*')
        .single();
      if (error) throw error;
      return json({ ok: true, catalogItem: data });
    }

    return json({ error: `Unknown admin action: ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
