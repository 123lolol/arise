import { corsHeaders, json } from '../_shared/cors.ts';
import { recomputePlayerAndLeaderboard, scoreAndPersistDay } from '../_shared/day-loader.ts';
import { ACTIVE_VERSION } from '../_shared/scoring/index.ts';
import { getServiceClient, requireUser } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const service = getServiceClient();
    const user = await requireUser(req, service);
    const body = await req.json();
    const dayMapId = String(body.dayMapId ?? '');
    if (!dayMapId) return json({ error: 'dayMapId is required' }, 400);

    const { data: dayMap, error } = await service
      .from('day_maps')
      .select('*')
      .eq('id', dayMapId)
      .eq('user_id', user.id)
      .single();
    if (error || !dayMap) return json({ error: 'Day map not found' }, 404);

    const nowIso = new Date().toISOString();

    // Close any open breaks
    await service
      .from('breaks')
      .update({ end_at: nowIso })
      .eq('day_map_id', dayMapId)
      .is('end_at', null);

    // Mark day finished
    await service
      .from('day_maps')
      .update({ status: 'finished', sleep_at: dayMap.sleep_at ?? nowIso })
      .eq('id', dayMapId);

    const { result } = await scoreAndPersistDay(service, dayMapId, ACTIVE_VERSION);
    await recomputePlayerAndLeaderboard(service, user.id, ACTIVE_VERSION);

    const { data: stats } = await service
      .from('player_stats')
      .select('*')
      .eq('user_id', user.id)
      .eq('pp_version', ACTIVE_VERSION)
      .single();

    return json({ dayResult: result, playerStats: stats });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
