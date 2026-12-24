// Lógica pura do documento do My Body (sem rede), espelhando as regras do index.html.
// Documento: { goals[], logs[], _agentKeys? }
// Meta (goal):     { id, name, target, unit, start, end, color }
// Registro (log):  { id, goalId, amount, unit, duration, durationMinutes, weight, date, entries? }

export const UNITS = ['reps', 'min', 'km', 'un'];
const DEFAULT_COLOR = '#D98C9A';
const MAX_AGENT_KEYS = 100;

export const emptyDoc = () => ({ goals: [], logs: [] });

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const todayStr = () => new Date().toISOString().slice(0, 10);

export function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function validateDoc(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return 'Documento inválido.';
  for (const field of ['goals', 'logs']) {
    if (!Array.isArray(doc[field])) return `Campo "${field}" deve ser uma lista.`;
  }
  return null;
}

// Normaliza para o formato conhecido, preservando o campo interno _agentKeys.
export function normalizeDoc(doc) {
  const base = doc && typeof doc === 'object' ? doc : {};
  return {
    goals: Array.isArray(base.goals) ? base.goals : [],
    logs: Array.isArray(base.logs) ? base.logs : [],
    ...(Array.isArray(base._agentKeys) ? { _agentKeys: base._agentKeys } : {}),
  };
}

// Versão pública do documento (sem campos internos), para o front/backup.
export function publicDoc(doc) {
  const { _agentKeys, ...rest } = normalizeDoc(doc);
  return rest;
}

export function docIsEmpty(doc) {
  const d = normalizeDoc(doc);
  return d.goals.length === 0 && d.logs.length === 0;
}

// --- Validação de meta ---
// Retorna { value } ou { error }.
export function validateGoalInput(input) {
  if (!input || typeof input !== 'object') return { error: 'Payload inválido.' };
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) return { error: 'Informe o nome da meta.' };
  if (name.length > 50) return { error: 'Nome da meta deve ter no máximo 50 caracteres.' };

  const target = Number(input.target);
  if (!Number.isFinite(target) || target <= 0) return { error: 'Informe uma quantidade total maior que zero.' };

  const unit = input.unit === undefined || input.unit === '' ? 'reps' : input.unit;
  if (!UNITS.includes(unit)) return { error: `Unidade inválida (use ${UNITS.join(', ')}).` };

  const start = input.start === undefined || input.start === '' ? todayStr() : input.start;
  if (!isValidDateString(start)) return { error: 'Data inicial inválida (use YYYY-MM-DD).' };

  const end = input.end === undefined || input.end === null ? '' : input.end;
  if (end !== '' && !isValidDateString(end)) return { error: 'Data final inválida (use YYYY-MM-DD ou deixe vazia).' };
  if (end && end < start) return { error: 'A data final precisa ser igual ou posterior à data inicial.' };

  const color = input.color === undefined || input.color === '' ? DEFAULT_COLOR : input.color;
  if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) {
    return { error: 'Cor inválida (use hexadecimal no formato #RRGGBB).' };
  }

  return { value: { name, target, unit, start, end, color } };
}

// --- Validação de registro de sessão ---
// Aceita entries (exercícios da sessão): sem amount, soma as entries;
// sem weight, soma as cargas das entries. Retorna { value } ou { error }.
export function validateLogInput(input, goals = []) {
  if (!input || typeof input !== 'object') return { error: 'Payload inválido.' };
  const goal = goals.find((g) => g.id === input.goalId);
  if (!goal) return { error: 'Meta não encontrada para este registro.' };

  let entries;
  if (input.entries !== undefined) {
    if (!Array.isArray(input.entries) || input.entries.length === 0) {
      return { error: 'Entries deve ser uma lista com pelo menos um exercício.' };
    }
    entries = [];
    for (const entry of input.entries) {
      if (!entry || typeof entry !== 'object') return { error: 'Exercício inválido na lista de entries.' };
      const amount = Number(entry.amount);
      if (!Number.isFinite(amount) || amount <= 0) return { error: 'Cada exercício precisa de uma quantidade maior que zero.' };
      const unit = entry.unit === undefined || entry.unit === '' ? goal.unit : entry.unit;
      if (!UNITS.includes(unit)) return { error: `Unidade inválida em exercício (use ${UNITS.join(', ')}).` };
      const weight = entry.weight === undefined || entry.weight === '' ? 0 : Number(entry.weight);
      if (!Number.isFinite(weight) || weight < 0) return { error: 'Carga do exercício deve ser zero ou maior.' };
      entries.push({ amount, unit, weight });
    }
  }

  const amount = input.amount === undefined && entries
    ? entries.reduce((sum, e) => sum + e.amount, 0)
    : Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Informe uma quantidade maior que zero.' };

  const unit = input.unit === undefined || input.unit === '' ? goal.unit : input.unit;
  if (!UNITS.includes(unit)) return { error: `Unidade inválida (use ${UNITS.join(', ')}).` };

  const date = input.date === undefined || input.date === '' ? todayStr() : input.date;
  if (!isValidDateString(date)) return { error: 'Data inválida (use YYYY-MM-DD).' };

  const rawDuration = input.durationMinutes !== undefined ? input.durationMinutes : input.duration;
  const durationMinutes = rawDuration === undefined || rawDuration === '' ? 0 : Number(rawDuration);
  if (!Number.isFinite(durationMinutes) || durationMinutes < 0) {
    return { error: 'Duração deve ser zero ou maior (em minutos).' };
  }

  const weight = input.weight === undefined && entries
    ? entries.reduce((sum, e) => sum + e.weight, 0)
    : input.weight === undefined || input.weight === '' ? 0 : Number(input.weight);
  if (!Number.isFinite(weight) || weight < 0) return { error: 'Carga deve ser zero ou maior.' };

  return {
    value: {
      goalId: goal.id,
      amount,
      unit,
      // O app grava os dois campos com o mesmo valor (minutos).
      duration: durationMinutes,
      durationMinutes,
      weight,
      date,
      ...(entries ? { entries } : {}),
    },
  };
}

// --- Idempotência do agente ---
function findDuplicate(current, idempotencyKey, kind, collection) {
  if (!idempotencyKey) return null;
  const seen = (current._agentKeys || []).find((k) => k.key === idempotencyKey && k.kind === kind);
  if (!seen) return null;
  return current[collection].find((item) => seen.ids.includes(item.id)) || null;
}

function withAgentKey(next, current, idempotencyKey, kind, id) {
  if (!idempotencyKey) return next;
  return {
    ...next,
    _agentKeys: [
      ...(current._agentKeys || []),
      { key: idempotencyKey, kind, ids: [id], at: new Date().toISOString() },
    ].slice(-MAX_AGENT_KEYS),
  };
}

const defaultIdGen = () => globalThis.crypto.randomUUID();

// --- Metas ---
export function applyCreateGoal(doc, input, { idempotencyKey, idGen = defaultIdGen } = {}) {
  const current = normalizeDoc(doc);
  const duplicate = findDuplicate(current, idempotencyKey, 'goal', 'goals');
  if (duplicate) return { doc: current, goal: duplicate, duplicate: true };
  const { value, error } = validateGoalInput(input);
  if (error) return { error };
  const goal = { id: idGen(), ...value };
  const next = withAgentKey({ ...current, goals: [...current.goals, goal] }, current, idempotencyKey, 'goal', goal.id);
  return { doc: next, goal, duplicate: false };
}

export function applyPatchGoal(doc, id, patch) {
  const current = normalizeDoc(doc);
  const index = current.goals.findIndex((g) => g.id === id);
  if (index === -1) return { error: 'Meta não encontrada.', status: 404 };
  if (!patch || typeof patch !== 'object') return { error: 'Payload inválido.' };
  const merged = { ...current.goals[index] };
  for (const field of ['name', 'target', 'unit', 'start', 'end', 'color']) {
    if (patch[field] !== undefined) merged[field] = patch[field];
  }
  const { value, error } = validateGoalInput(merged);
  if (error) return { error };
  const updated = { ...merged, ...value };
  const goals = [...current.goals];
  goals[index] = updated;
  return { doc: { ...current, goals }, goal: updated };
}

// Excluir a meta apaga também os registros ligados a ela (igual ao app).
export function applyDeleteGoal(doc, id) {
  const current = normalizeDoc(doc);
  const removed = current.goals.find((g) => g.id === id);
  if (!removed) return { error: 'Meta não encontrada.', status: 404 };
  const removedLogs = current.logs.filter((x) => x.goalId === id).length;
  return {
    doc: {
      ...current,
      goals: current.goals.filter((g) => g.id !== id),
      logs: current.logs.filter((x) => x.goalId !== id),
    },
    removed,
    removedLogs,
  };
}

// --- Registros de sessão ---
export function applyCreateLog(doc, input, { idempotencyKey, idGen = defaultIdGen } = {}) {
  const current = normalizeDoc(doc);
  const duplicate = findDuplicate(current, idempotencyKey, 'log', 'logs');
  if (duplicate) return { doc: current, log: duplicate, duplicate: true };
  const { value, error } = validateLogInput(input, current.goals);
  if (error) return { error };
  const log = { id: idGen(), ...value };
  const next = withAgentKey({ ...current, logs: [...current.logs, log] }, current, idempotencyKey, 'log', log.id);
  return { doc: next, log, duplicate: false };
}

export function applyPatchLog(doc, id, patch) {
  const current = normalizeDoc(doc);
  const index = current.logs.findIndex((x) => x.id === id);
  if (index === -1) return { error: 'Registro não encontrado.', status: 404 };
  if (!patch || typeof patch !== 'object') return { error: 'Payload inválido.' };
  const merged = { ...current.logs[index] };
  for (const field of ['goalId', 'amount', 'unit', 'weight', 'date', 'entries']) {
    if (patch[field] !== undefined) merged[field] = patch[field];
  }
  // duration e durationMinutes são o mesmo valor no app; aceita qualquer um.
  if (patch.durationMinutes !== undefined) merged.durationMinutes = patch.durationMinutes;
  else if (patch.duration !== undefined) merged.durationMinutes = patch.duration;
  delete merged.duration;
  // Entries novas sem amount/weight explícitos: recalcula pela soma.
  if (patch.entries !== undefined && patch.amount === undefined) delete merged.amount;
  if (patch.entries !== undefined && patch.weight === undefined) delete merged.weight;
  const { value, error } = validateLogInput(merged, current.goals);
  if (error) return { error };
  const updated = { ...merged, ...value };
  if (!value.entries) delete updated.entries;
  const logs = [...current.logs];
  logs[index] = updated;
  return { doc: { ...current, logs }, log: updated };
}

export function applyDeleteLog(doc, id) {
  const current = normalizeDoc(doc);
  const removed = current.logs.find((x) => x.id === id);
  if (!removed) return { error: 'Registro não encontrado.', status: 404 };
  return { doc: { ...current, logs: current.logs.filter((x) => x.id !== id) }, removed };
}

// --- Listagens e resumo ---
export function listGoals(doc) {
  return [...normalizeDoc(doc).goals];
}

export function listLogs(doc, { from, to, goalId } = {}) {
  return normalizeDoc(doc).logs
    .filter((x) => (!from || x.date >= from) && (!to || x.date <= to) && (!goalId || x.goalId === goalId))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export function durationOf(log) {
  if (log.durationMinutes != null) return Math.max(0, Number(log.durationMinutes) || 0);
  if (log.durationSeconds != null) return Math.max(0, Number(log.durationSeconds) || 0) / 60;
  return Math.max(0, Number(log.duration) || 0);
}

// Semana atual de segunda a domingo, a partir de `today` (YYYY-MM-DD).
export function weekRange(today = todayStr()) {
  const d = new Date(`${today}T12:00:00Z`);
  const mondayOffset = (d.getUTCDay() + 6) % 7;
  const start = new Date(d.getTime() - mondayOffset * 86400000);
  const end = new Date(start.getTime() + 6 * 86400000);
  return { weekStart: start.toISOString().slice(0, 10), weekEnd: end.toISOString().slice(0, 10) };
}

export function summarize(doc, today = todayStr()) {
  const { goals, logs } = normalizeDoc(doc);
  const { weekStart, weekEnd } = weekRange(today);

  const goalSummaries = goals.map((goal) => {
    const own = logs.filter((x) => x.goalId === goal.id);
    const total = round2(own.reduce((sum, x) => sum + (Number(x.amount) || 0), 0));
    return {
      ...goal,
      total,
      percent: goal.target > 0 ? Math.round((total / goal.target) * 1000) / 10 : 0,
      sessions: own.length,
      minutes: round2(own.reduce((sum, x) => sum + durationOf(x), 0)),
    };
  });

  const sorted = [...logs].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const last = sorted[0] || null;

  return {
    today,
    weekStart,
    weekEnd,
    goals: goalSummaries,
    totals: {
      goals: goals.length,
      sessions: logs.length,
      minutesTotal: round2(logs.reduce((sum, x) => sum + durationOf(x), 0)),
      minutesWeek: round2(
        logs.filter((x) => x.date >= weekStart && x.date <= weekEnd)
          .reduce((sum, x) => sum + durationOf(x), 0),
      ),
      sessionsWeek: logs.filter((x) => x.date >= weekStart && x.date <= weekEnd).length,
      lastSession: last
        ? { ...last, goalName: goals.find((g) => g.id === last.goalId)?.name || null, minutes: round2(durationOf(last)) }
        : null,
    },
  };
}
