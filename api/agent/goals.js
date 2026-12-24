import {
  applyCreateGoal,
  applyDeleteGoal,
  applyPatchGoal,
  listGoals,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);
  const params = queryParams(req);

  if (req.method === 'GET') {
    const { data } = await loadDoc();
    return sendJson(res, 200, { goals: listGoals(data) });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    const result = applyCreateGoal(data, body, {
      idempotencyKey: req.headers['idempotency-key'] || undefined,
    });
    if (result.error) throw new HttpError(result.status || 400, result.error);
    if (!result.duplicate) await saveDoc(result.doc);
    return sendJson(res, result.duplicate ? 200 : 201, {
      goal: result.goal,
      duplicate: result.duplicate,
    });
  }

  const id = params.get('id');
  if (!id) throw new HttpError(400, 'Informe o id da meta (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchGoal(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { goal: result.goal });
  }

  // DELETE (apaga também os registros ligados à meta, igual ao app)
  const result = applyDeleteGoal(data, id);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed, removedLogs: result.removedLogs });
});
