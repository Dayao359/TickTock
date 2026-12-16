const randomUUID = () => crypto.randomUUID();
import { kinds, schemas, type Kind, type LocalRecord } from './model';

export type ImportMode = 'overwrite' | 'append';
type Value = NonNullable<LocalRecord['value']>;
const key = (kind: Kind, id: string) => kind + '/' + id;

// Compare user-visible fields, ignoring storage metadata and generated child IDs.
function fingerprint(kind: Kind, value: Value) {
  const fields: Value = { ...schemas[kind].parse(value) };
  if (kind === 'tasks') {
    delete fields.createdAt;
    delete fields.order;
    delete fields.deletedAt;
    delete fields.reminderFired;
    delete fields.sourceId;
    fields.subtasks = (fields.subtasks as { title: string; completed: boolean }[]).map((s) => [s.title, s.completed]);
  } else if (kind === 'habits') {
    fields.entries = (fields.entries as { day: string }[]).map((e) => e.day).sort();
    delete fields.keepCompletionAfterGoalEdit;
  }
  return JSON.stringify(fields);
}

export function planImport(source: LocalRecord[], current: LocalRecord[], mode: ImportMode) {
  const existing = new Map(current.filter((r) => r.value).map((r) => [key(r.kind, r.id), r]));
  const incoming = source.filter((r): r is LocalRecord & { value: Value } => !!r.value);
  const targets = new Map<string, string>();
  const output: LocalRecord[] = [];
  let updated = 0;
  function reference(kind: Kind, id: unknown) {
    if (typeof id !== 'string') return null;
    return targets.get(key(kind, id)) ?? (existing.has(key(kind, id)) ? id : null);
  }

  for (const kind of kinds) {
    const rows = incoming.filter((r) => r.kind === kind);
    const byContent = new Map<string, string[]>();
    if (mode === 'overwrite') {
      // Reserve identity matches first, so a same-content row cannot take another record's place.
      const reserved = new Set(rows.map((r) => r.id));
      for (const r of current) {
        if (r.kind !== kind || !r.value || reserved.has(r.id)) continue;
        const hash = fingerprint(kind, r.value);
        const ids = byContent.get(hash) ?? [];
        ids.push(r.id);
        byContent.set(hash, ids);
      }
    }
    const start = output.length;
    for (const row of rows) {
      const value: Value = { ...schemas[kind].parse(row.value) };
      if (kind === 'tasks') value.groupId = reference('groups', value.groupId);
      if (kind === 'focus-sessions') value.taskId = reference('tasks', value.taskId);
      const id =
        mode === 'append'
          ? randomUUID()
          : existing.has(key(kind, row.id))
            ? row.id
            : (byContent.get(fingerprint(kind, value))?.pop() ?? row.id);
      if (existing.has(key(kind, id))) updated++;
      targets.set(key(kind, row.id), id);
      output.push({ kind, id, value, revision: randomUUID() });
    }
    if (kind === 'tasks') {
      for (const row of output.slice(start)) row.value!.sourceId = reference('tasks', row.value!.sourceId);
    }
  }
  return { records: output, added: output.length - updated, updated };
}
