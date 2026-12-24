import {
  applyCreateLog,
  applyDeleteLog,
  applyPatchLog,
  isValidDateString,
  listLogs,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);
  const params = queryParams(req);

  if (req.method === 'GET') {
    const from = params.get('from') || undefined;
    const to = params.get('to') || undefined;
    if ((from && !isValidDateString(from)) || (to && !isValidDateString(to))) {
      throw new HttpError(400, 'Parâmetros from/to devem estar no formato YYYY-MM-DD.');
    }
    const { data } = await loadDoc();
    const logs = listLogs(data, { from, to, goalId: params.get('goalId') || undefined });
    return sendJson(res, 200, { logs });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    const result = applyCreateLog(data, body, {
      idempotencyKey: req.headers['idempotency-key'] || undefined,
    });
    if (result.error) throw new HttpError(result.status || 400, result.error);
    if (!result.duplicate) await saveDoc(result.doc);
    return sendJson(res, result.duplicate ? 200 : 201, {
      log: result.log,
      duplicate: result.duplicate,
    });
  }

  const id = params.get('id');
  if (!id) throw new HttpError(400, 'Informe o id do registro (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchLog(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { log: result.log });
  }

  // DELETE
  const result = applyDeleteLog(data, id);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed });
});
