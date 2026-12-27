import { z } from 'zod';
import { operations, parseCommand, type Draft } from './commands';
import {
  AiError, checkInstruction, clarification, decodeMessage, draftName, feedback, needsName, prohibited, validateDraft, type Disabled,
} from './sandbox';

export type PlanItem =
  | { draft: Draft; dependsOn?: number; missing?: 'date' | 'name' | 'amount' | 'group' }
  | { blocked: string; title: string };

const MAX = 5;
const excess = '每次最多处理 5 个需求，请分开填写。';
const invalid = '拆分结果不完整或格式不正确，请调整指令后重试。';
const blocked = (title: string, reason: string): PlanItem => ({ title, blocked: reason });
const disabledText = '该操作的权限已关闭，请在 AI 设置中检查。';

// Split at explicit clause boundaries only. Keep quoted names and multiple
// preferences for the same focus timer in one clause.
function clauses(text: string) {
  const quoted: string[] = [];
  const masked = text.replace(/[「“《"]([^」”》"]+)[」”》"]/g, part => {
    quoted.push(part);
    return '\u0001' + (quoted.length - 1) + '\u0001';
  });
  const out: string[] = [];
  const parts = masked.split(/[\r\n,，；;。]+|然后|接着|并且|同时(?=创建|新建|设置)|(?:并|再)(?=帮我|建|创|加|添|设|调|往|把|在|删|清空|导出)|\s+(?:and then|then|and)\s+(?=(?:set|create|add|delete|export|remove|clear)\b)/i);
  for (const raw of parts) {
    const part = raw.trim().replace(/\u0001(\d+)\u0001/g, (_, i) => quoted[Number(i)]);
    if (!part) continue;
    const last = out[out.length - 1];
    if (last && !prohibited(last) && !prohibited(part) &&
      /番茄|专注|短休|长休/.test(last) && /^(?:设置?)?(?:短休|长休|每\d+轮)/.test(part)) {
      out[out.length - 1] += '，' + part;
    } else out.push(part);
  }
  if (!out.length) throw new AiError(feedback.ambiguous);
  if (out.length > MAX) throw new AiError(excess);
  return out;
}

function groupReference(input: string) {
  return /(?:往|在|向|到|进|放入|加入)(?:里面|里边|其中|这里|该清单|这个清单|刚建的清单)|(?:往|在|向|到|进|加入|放入).{1,30}清单(?:中|里|内)?(?:加|添加|创建|新建)|(?:放|加)到.{0,30}清单/.test(input);
}

function offline(input: string, now: Date, multiple: boolean): PlanItem {
  const group = groupReference(input);
  const text = group
    ? input.replace(/^(?:往|在|向|到)(?:里面|里边|其中|这里|.{0,30}清单[里内中]?)\s*(?:添加|创建|新建|加)?/, '')
      .replace(/(?:放|加)到.{0,30}清单$/, '').replace(/的任务$/, '任务')
    : input.replace(/^加(?:一个|个)?/, '');
  const draft = parseCommand(group && !/任务|待办/.test(text) ? '任务' + text : text, now, multiple);
  if ('error' in draft) return blocked(input, draft.error);
  if (needsName(draft)) return { draft, missing: 'name' };
  if (draft.kind === 'countdown' && !draft.date) return { draft, missing: 'date' };
  return { draft };
}

// Keep rejected clauses entirely local. Only the remaining ones are reassembled
// into the user message, preserving their relative order and reference indices.
export function preparePlan(input: string, disabled: Disabled, now: Date) {
  checkInstruction(input);
  const pieces = clauses(input);
  const slots = pieces.map(text => {
    const reason = prohibited(text);
    if (reason) return { text, local: blocked(text, reason) };
    const guess = offline(text, now, pieces.length > 1);
    if ('draft' in guess && disabled[guess.draft.kind]) return { text, local: blocked(text, disabledText) };
    return { text };
  });
  const safe = slots.filter(slot => !slot.local);
  const limit = MAX - (slots.length - safe.length);
  return { slots, text: safe.map(slot => slot.text).join('\n'), limit, disabled, now };
}

type Plan = ReturnType<typeof preparePlan>;

function finish(items: PlanItem[], disabled: Disabled): PlanItem[] {
  const seen = new Set<string>();
  const checked = items.map((item, index) => {
    if (!('draft' in item)) return item;
    const d = item.draft;
    if (item.dependsOn !== undefined) {
      const parent = items[item.dependsOn];
      if (d.kind !== 'task' || item.dependsOn >= index || !parent || !('draft' in parent) ||
          parent.draft.kind !== 'list') throw new AiError(invalid);
    }
    const id = JSON.stringify([item.dependsOn, d.kind === 'focus' ? 'focus' : d]);
    if (seen.has(id)) throw new AiError('发现重复的需求，请检查后重试。');
    seen.add(id);
    if (disabled[d.kind]) return blocked(operations[d.kind], disabledText);
    if (item.dependsOn !== undefined && disabled.list) return { draft: d, missing: 'group' as const };
    return item;
  });
  if (checked.length === 1 && 'blocked' in checked[0]) throw new AiError(checked[0].blocked);
  return checked;
}

function resolveGroup(item: PlanItem, text: string, earlier: PlanItem[]) {
  if (!('draft' in item) || item.draft.kind !== 'task' || item.dependsOn !== undefined || !groupReference(text)) return;
  const implicit = /里面|里边|其中|这里|该清单|这个清单|刚建的清单/.test(text);
  const lists = earlier.flatMap((p, index) =>
    'draft' in p && p.draft.kind === 'list' && (implicit || (p.draft.title && text.includes(p.draft.title + '清单')))
      ? [index] : []);
  if (lists.length === 1) item.dependsOn = lists[0];
  else item.missing = 'group';
}

export function parsePlan(input: string, now = new Date(), disabled: Disabled = {}): PlanItem[] {
  const plan = preparePlan(input, disabled, now);
  const items: PlanItem[] = [];
  for (const { text, local } of plan.slots) {
    const item = local ?? offline(text, now, plan.slots.length > 1);
    resolveGroup(item, text, items);
    items.push(item);
  }
  return finish(items, disabled);
}

const envelope = z.object({
  kind: z.literal('plan'), items: z.array(z.unknown()).min(1).max(MAX),
}).strict();
const incompleteDate = z.object({ kind: z.literal('countdown'), title: draftName(80), date: z.literal('') }).strict();
const indexSchema = z.number().int().min(0).max(MAX - 1);

function decodeItem(raw: unknown, plan: Plan, text: string, indices: number[], multiple: boolean): PlanItem {
  const clarify = clarification.safeParse(raw);
  if (clarify.success) {
    if (clarify.data.reason === 'multiple') throw new AiError(excess);
    if (multiple && (clarify.data.reason === 'date' || clarify.data.reason === 'name')) {
      const local = offline(text, plan.now, true);
      if ('draft' in local && local.missing === clarify.data.reason) return local;
    }
    return blocked(text || '待补充', feedback[clarify.data.reason]);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AiError(invalid);
  const { dependsOn, ...value } = raw as Record<string, unknown>;
  if (value.kind === 'countdown' && (value.date === '' || value.date === undefined)) {
    const result = incompleteDate.safeParse({ ...value, date: '' });
    if (dependsOn !== undefined || !result.success) throw new AiError(invalid);
    if (!multiple) throw new AiError(feedback.date);
    return { draft: result.data, missing: 'date' };
  }
  const draft = validateDraft(value, {}, plan.now, text, multiple);
  const item: PlanItem = needsName(draft) ? { draft, missing: 'name' } : { draft };
  if (dependsOn === undefined) return item;
  const ref = indexSchema.safeParse(dependsOn);
  if (draft.kind !== 'task' || !ref.success || ref.data >= indices.length) throw new AiError(invalid);
  return { ...item, dependsOn: indices[ref.data] };
}

export function decodePlan(plan: Plan, body?: string): PlanItem[] {
  const items: PlanItem[] = [];
  const allowed = plan.slots.filter(slot => !slot.local);
  if (!allowed.length) return finish(plan.slots.map(slot => slot.local!), plan.disabled);
  if (!body) throw new AiError(invalid);
  const data = decodeMessage(body);
  const parsed = envelope.safeParse(data);
  const raw = parsed.success ? parsed.data.items : [data];
  if (raw.length > plan.limit) throw new AiError(excess);
  if (raw.length === 1 && clarification.safeParse(raw[0]).data?.reason === 'multiple') throw new AiError(excess);
  const aligned = raw.length === allowed.length;
  // If the model splits a sentence further, there must still be a plausible
  // boundary. Never let it reorder or hide locally blocked instructions.
  if (!aligned) {
    const joins = plan.text.match(/再|和|并|还|也|以及|、|然后|同时|另外|\band\b/gi)?.length ?? 0;
    if (allowed.length !== plan.slots.length || raw.length < allowed.length ||
        raw.length > allowed.length + joins) throw new AiError(invalid);
  }
  const indices: number[] = [];
  const slots = aligned ? plan.slots : raw.map(() => ({ text: '', local: undefined }));
  for (const { text, local } of slots) {
    if (local) {
      items.push(local);
      continue;
    }
    const item = decodeItem(raw[indices.length], plan, text, indices, slots.length > 1);
    resolveGroup(item, text, items);
    indices.push(items.length);
    items.push(item);
  }
  return finish(items, plan.disabled);
}
