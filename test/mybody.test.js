import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  applyCreateGoal,
  applyCreateLog,
  applyDeleteGoal,
  applyDeleteLog,
  applyPatchGoal,
  applyPatchLog,
  emptyDoc,
  listLogs,
  publicDoc,
  summarize,
  validateDoc,
  validateGoalInput,
  validateLogInput,
  weekRange,
} from '../api/_lib/data.js';
import { renderIconPng } from '../api/icon.js';

const goalInput = {
  name: 'Flexões', target: 90, unit: 'reps',
  start: '2026-12-01', end: '2027-01-31', color: '#ff4fa3',
};

function docWithGoal() {
  return applyCreateGoal(emptyDoc(), goalInput, { idGen: () => 'g1' }).doc;
}

test('validateDoc/normalize/publicDoc: arrays obrigatórias e _agentKeys fora da resposta pública', () => {
  assert.equal(validateDoc({ goals: [], logs: [] }), null);
  assert.ok(validateDoc({ goals: [] }));
  assert.ok(validateDoc(null));
  const pub = publicDoc({ goals: [], logs: [], _agentKeys: [{ key: 'k' }], extra: 1 });
  assert.deepEqual(pub, { goals: [], logs: [] });
});

test('meta: validação de nome, target, unidade, datas e cor', () => {
  assert.equal(validateGoalInput(goalInput).value.name, 'Flexões');
  assert.ok(validateGoalInput({ ...goalInput, name: '  ' }).error);
  assert.ok(validateGoalInput({ ...goalInput, name: 'x'.repeat(51) }).error);
  assert.ok(validateGoalInput({ ...goalInput, target: 0 }).error);
  assert.ok(validateGoalInput({ ...goalInput, target: 'abc' }).error);
  assert.ok(validateGoalInput({ ...goalInput, unit: 'kg' }).error);
  assert.ok(validateGoalInput({ ...goalInput, start: '01/12/2026' }).error);
  assert.ok(validateGoalInput({ ...goalInput, start: '2026-02-30' }).error);
  assert.ok(validateGoalInput({ ...goalInput, end: '2026-11-30' }).error); // fim antes do início
  assert.equal(validateGoalInput({ ...goalInput, end: '' }).value.end, ''); // sem prazo
  assert.ok(validateGoalInput({ ...goalInput, color: 'rosa' }).error);
  const minimal = validateGoalInput({ name: 'Corrida', target: 50, unit: 'km' }).value;
  assert.equal(minimal.end, '');
  assert.match(minimal.start, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(minimal.color, /^#[0-9a-fA-F]{6}$/);
});

test('meta: criar, editar e excluir (excluir apaga os registros ligados)', () => {
  let doc = docWithGoal();
  assert.equal(doc.goals.length, 1);

  const patched = applyPatchGoal(doc, 'g1', { target: 120, end: '' });
  assert.equal(patched.goal.target, 120);
  assert.equal(patched.goal.name, 'Flexões'); // resto preservado
  assert.equal(applyPatchGoal(doc, 'nada', { target: 1 }).status, 404);
  assert.ok(applyPatchGoal(doc, 'g1', { end: '2026-01-01' }).error); // fim < início
  doc = patched.doc;

  doc = applyCreateLog(doc, { goalId: 'g1', amount: 15, date: '2026-12-24' }, { idGen: () => 'l1' }).doc;
  doc = applyCreateGoal(doc, { ...goalInput, name: 'Agachamentos' }, { idGen: () => 'g2' }).doc;
  doc = applyCreateLog(doc, { goalId: 'g2', amount: 20, date: '2026-12-24' }, { idGen: () => 'l2' }).doc;

  const removed = applyDeleteGoal(doc, 'g1');
  assert.equal(removed.removed.name, 'Flexões');
  assert.equal(removed.removedLogs, 1);
  assert.equal(removed.doc.goals.length, 1);
  assert.deepEqual(removed.doc.logs.map((x) => x.id), ['l2']); // registro da outra meta fica
  assert.equal(applyDeleteGoal(doc, 'nada').status, 404);
});

test('registro: validação (meta existente, amount, data, duração, carga, entries)', () => {
  const doc = docWithGoal();
  const ok = validateLogInput({ goalId: 'g1', amount: 15, date: '2026-12-24', durationMinutes: 35, weight: 10 }, doc.goals);
  assert.equal(ok.value.unit, 'reps'); // herda a unidade da meta
  assert.equal(ok.value.duration, 35);
  assert.equal(ok.value.durationMinutes, 35);

  assert.ok(validateLogInput({ goalId: 'nada', amount: 15 }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', amount: 0 }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', amount: -5 }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', amount: 15, date: '24/12/2026' }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', amount: 15, durationMinutes: -1 }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', amount: 15, weight: -2 }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', amount: 15, unit: 'kg' }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', entries: [] }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', entries: [{ amount: 0 }] }, doc.goals).error);
  assert.ok(validateLogInput({ goalId: 'g1', entries: [{ amount: 10, weight: -1 }] }, doc.goals).error);

  // entries sem amount/weight: soma os exercícios (igual ao app)
  const fromEntries = validateLogInput({
    goalId: 'g1', date: '2026-12-24', duration: 40,
    entries: [{ amount: 15, weight: 10 }, { amount: 12, weight: 10 }],
  }, doc.goals).value;
  assert.equal(fromEntries.amount, 27);
  assert.equal(fromEntries.weight, 20);
  assert.equal(fromEntries.durationMinutes, 40); // aceita o campo legado duration
  assert.equal(fromEntries.entries.length, 2);
  assert.equal(fromEntries.entries[0].unit, 'reps');
});

test('registro: criar, editar (recalcula entries) e excluir', () => {
  let doc = docWithGoal();
  const created = applyCreateLog(doc, {
    goalId: 'g1', date: '2026-12-24', durationMinutes: 30,
    entries: [{ amount: 15, weight: 10 }, { amount: 15, weight: 10 }],
  }, { idGen: () => 'l1' });
  assert.equal(created.log.amount, 30);
  doc = created.doc;

  const patched = applyPatchLog(doc, 'l1', { entries: [{ amount: 20, weight: 12 }] });
  assert.equal(patched.log.amount, 20); // recalculado
  assert.equal(patched.log.weight, 12);
  assert.equal(patched.log.durationMinutes, 30); // preservado
  doc = patched.doc;

  const patchedDuration = applyPatchLog(doc, 'l1', { duration: 45 });
  assert.equal(patchedDuration.log.durationMinutes, 45);
  assert.equal(patchedDuration.log.duration, 45);
  assert.equal(applyPatchLog(doc, 'nada', { amount: 1 }).status, 404);
  assert.ok(applyPatchLog(doc, 'l1', { goalId: 'nada' }).error);

  const removed = applyDeleteLog(patchedDuration.doc, 'l1');
  assert.equal(removed.doc.logs.length, 0);
  assert.equal(applyDeleteLog(doc, 'nada').status, 404);
});

test('idempotência: mesma chave não duplica meta nem registro; teto de 100 chaves', () => {
  let doc = emptyDoc();
  const first = applyCreateGoal(doc, goalInput, { idempotencyKey: 'meta-1', idGen: () => 'g1' });
  doc = first.doc;
  const again = applyCreateGoal(doc, goalInput, { idempotencyKey: 'meta-1', idGen: () => 'gX' });
  assert.equal(again.duplicate, true);
  assert.equal(again.goal.id, 'g1');
  assert.equal(again.doc.goals.length, 1);

  const log1 = applyCreateLog(doc, { goalId: 'g1', amount: 15, date: '2026-12-24' },
    { idempotencyKey: 'treino-1', idGen: () => 'l1' });
  doc = log1.doc;
  const log2 = applyCreateLog(doc, { goalId: 'g1', amount: 15, date: '2026-12-24' },
    { idempotencyKey: 'treino-1', idGen: () => 'lX' });
  assert.equal(log2.duplicate, true);
  assert.equal(log2.log.id, 'l1');
  assert.equal(log2.doc.logs.length, 1);

  // Mesma chave em outro tipo não colide.
  const otherKind = applyCreateLog(doc, { goalId: 'g1', amount: 5, date: '2026-12-24' },
    { idempotencyKey: 'meta-1', idGen: () => 'l2' });
  assert.equal(otherKind.duplicate, false);

  // Teto: só as últimas 100 chaves ficam guardadas.
  let many = docWithGoal();
  for (let i = 0; i < 105; i++) {
    many = applyCreateLog(many, { goalId: 'g1', amount: 1, date: '2026-12-24' },
      { idempotencyKey: `k${i}`, idGen: () => `l${i}` }).doc;
  }
  assert.equal(many._agentKeys.length, 100);
  assert.equal(many._agentKeys[0].key, 'k5');
  assert.equal(publicDoc(many)._agentKeys, undefined);
});

test('listLogs: filtros from/to/goalId e ordem da mais recente para a mais antiga', () => {
  let doc = docWithGoal();
  doc = applyCreateGoal(doc, { ...goalInput, name: 'Corrida', unit: 'km' }, { idGen: () => 'g2' }).doc;
  const add = (id, goalId, date) => {
    doc = applyCreateLog(doc, { goalId, amount: 10, date }, { idGen: () => id }).doc;
  };
  add('a', 'g1', '2026-12-20'); add('b', 'g1', '2026-12-24'); add('c', 'g2', '2026-12-22');
  assert.deepEqual(listLogs(doc).map((x) => x.id), ['b', 'c', 'a']);
  assert.deepEqual(listLogs(doc, { goalId: 'g1' }).map((x) => x.id), ['b', 'a']);
  assert.deepEqual(listLogs(doc, { from: '2026-12-21', to: '2026-12-23' }).map((x) => x.id), ['c']);
});

test('summary: progresso por meta, minutos da semana (seg-dom) e última sessão', () => {
  // 2026-12-24 é quinta; semana de segunda 21/12 a domingo 27/12.
  assert.deepEqual(weekRange('2026-12-24'), { weekStart: '2026-12-21', weekEnd: '2026-12-27' });
  assert.deepEqual(weekRange('2026-12-27'), { weekStart: '2026-12-21', weekEnd: '2026-12-27' }); // domingo
  assert.deepEqual(weekRange('2026-12-28'), { weekStart: '2026-12-28', weekEnd: '2027-01-03' }); // segunda

  let doc = docWithGoal(); // Flexões, meta 90 reps
  const add = (id, amount, date, durationMinutes) => {
    doc = applyCreateLog(doc, { goalId: 'g1', amount, date, durationMinutes }, { idGen: () => id }).doc;
  };
  add('a', 30, '2026-12-14', 20); // semana anterior
  add('b', 15, '2026-12-22', 35); // esta semana
  add('c', 15, '2026-12-24', 40); // hoje

  const s = summarize(doc, '2026-12-24');
  assert.equal(s.goals[0].total, 60);
  assert.equal(s.goals[0].percent, 66.7);
  assert.equal(s.goals[0].sessions, 3);
  assert.equal(s.goals[0].minutes, 95);
  assert.equal(s.totals.sessions, 3);
  assert.equal(s.totals.minutesTotal, 95);
  assert.equal(s.totals.minutesWeek, 75);
  assert.equal(s.totals.sessionsWeek, 2);
  assert.equal(s.totals.lastSession.id, 'c');
  assert.equal(s.totals.lastSession.goalName, 'Flexões');
  assert.equal(s.totals.lastSession.minutes, 40);

  const empty = summarize(emptyDoc(), '2026-12-24');
  assert.equal(empty.totals.sessions, 0);
  assert.equal(empty.totals.lastSession, null);
});

test('ícone: PNG válido nas dimensões pedidas (192/512/maskable/apple)', () => {
  const cases = [
    [192, {}], [512, {}],
    [512, { radius: 0, pulseScale: 0.78 }],
    [180, { radius: 0 }],
  ];
  for (const [size, opts] of cases) {
    const png = renderIconPng(size, opts);
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]); // assinatura PNG
    assert.equal(png.toString('ascii', 12, 16), 'IHDR');
    assert.equal(png.readUInt32BE(16), size); // largura
    assert.equal(png.readUInt32BE(20), size); // altura
    assert.equal(png[24], 8); // bits por canal
    assert.equal(png[25], 6); // RGBA
    assert.ok(png.length > 1000);
  }
});
