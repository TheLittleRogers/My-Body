import { createSessionToken, sessionCookieHeader, verifySecret } from './_lib/auth.js';
import { handler, readBody, sendJson } from './_lib/http.js';
import { HttpError, requireEnv } from './_lib/store.js';

export default handler(['POST'], async (req, res) => {
  requireEnv(['MYBODY_PASSWORD_HASH', 'SESSION_SECRET']);
  const body = await readBody(req);
  if (!verifySecret(body?.password, process.env.MYBODY_PASSWORD_HASH)) {
    throw new HttpError(401, 'Senha incorreta.');
  }
  const token = createSessionToken(process.env.SESSION_SECRET);
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader(token) });
});
