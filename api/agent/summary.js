import { isValidDateString, summarize } from '../_lib/data.js';
import { handler, queryParams, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc } from '../_lib/store.js';

export default handler(['GET'], async (req, res) => {
  requireAgentKey(req);
  const today = queryParams(req).get('today') || undefined;
  if (today && !isValidDateString(today)) {
    throw new HttpError(400, 'Parâmetro today deve estar no formato YYYY-MM-DD.');
  }
  const { data } = await loadDoc();
  sendJson(res, 200, summarize(data, today));
});
