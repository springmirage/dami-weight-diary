import type { WeighIn } from "./weight-diary";

type Change = { before: WeighIn | null; after: WeighIn };
const pendingKey = "springmirage.dami-diary.pending.v1";
const cachedKey = "springmirage.dami-diary.last-shared.v1";
const api = "https://api.github.com/repos/springmirage/dami-weight-diary/contents/records.json";
const source = "https://raw.githubusercontent.com/springmirage/dami-weight-diary/main/records.json";

async function timedFetch(url: string, milliseconds: number, options: RequestInit = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (options.signal?.aborted) cancel();
  const timer = setTimeout(cancel, milliseconds);
  try { return await fetch(url, { ...options, signal: controller.signal }); }
  finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; }
  catch { return fallback; }
}

function remember(rows: WeighIn[]) {
  try { localStorage.setItem(cachedKey, JSON.stringify(rows)); }
  catch { /* Reading the published site still works without browser storage. */ }
}

export const pending = () => read<Change[]>(pendingKey, []);

function overlay(base: WeighIn[], changes: Change[]) {
  const rows = new Map(base.map((row) => [row.id, row]));
  for (const { after } of changes) rows.set(after.id, after);
  return [...rows.values()];
}

export async function loadRecords(signal: AbortSignal) {
  for (const url of [`${source}?t=${Date.now()}`, "./records.json"]) {
    try {
      const response = await timedFetch(url, 4500, { cache: "no-store", signal });
      if (!response.ok) continue;
      const base = await response.json() as WeighIn[];
      if (!Array.isArray(base)) continue;
      remember(base);
      return overlay(base, pending());
    } catch {
      if (signal.aborted) throw new Error("已取消读取。");
    }
  }
  const cached = read<WeighIn[] | null>(cachedKey, null);
  if (cached) return overlay(cached, pending());
  throw new Error("称重记录暂时无法读取，请重试。");
}

export function saveLocal(after: WeighIn, before: WeighIn | null) {
  const edits = pending();
  const original = edits.find((edit) => edit.after.id === after.id);
  try {
    const remaining = edits.filter((edit) => edit.after.id !== after.id);
    const entry = { before: original ? original.before : before, after };
    localStorage.setItem(pendingKey, JSON.stringify([...remaining, entry]));
  } catch {
    throw new Error("这个浏览器无法保存记录，请检查浏览器储存设置。");
  }
}

function unchanged(a: WeighIn | undefined, b: WeighIn | null) {
  return b === null ? a === undefined : !!a && a.id === b.id && a.cat === b.cat &&
    a.day === b.day && a.weightMg === b.weightMg && a.note === b.note;
}

export async function publishPending(token: string) {
  const changes = pending();
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  };
  const current = await timedFetch(api, 15000, { headers, cache: "no-store" });
  if (!current.ok) throw new Error("GitHub 无法读取记录。请检查令牌是否适用于此仓库。");
  const { sha, content } = await current.json() as { sha: string; content: string };
  const bytes = Uint8Array.from(atob(content.replace(/\s/g, "")), (char) => char.charCodeAt(0));
  const remote = JSON.parse(new TextDecoder().decode(bytes)) as WeighIn[];
  const remoteById = new Map(remote.map((row) => [row.id, row]));
  if (changes.some(({ before, after }) => !unchanged(remoteById.get(after.id), before) && !unchanged(remoteById.get(after.id), after))) {
    throw new Error("其他设备已修改其中一笔记录。试着修改本机记录后再同步。");
  }
  const merged = overlay(remote, changes);
  if (new Set(merged.map(({ cat, day }) => `${cat}/${day}`)).size !== merged.length) {
    throw new Error("GitHub 已有同一只猫同一天的记录。请先核对日期再同步。");
  }
  const payload = new TextEncoder().encode(JSON.stringify(merged, null, 2) + "\n");
  const base64 = btoa(Array.from(payload, (byte) => String.fromCharCode(byte)).join(""));
  const updated = await timedFetch(api, 18000, {
    method: "PUT", headers,
    body: JSON.stringify({ message: "更新猫咪称重记录", branch: "main", sha, content: base64 }),
  });
  if (updated.status === 409) throw new Error("有其他设备刚刚同步过，请重试。");
  if (!updated.ok) throw new Error("GitHub 拒绝写入，请核对令牌的仓库内容读写权限。");
  remember(merged);
  const pushed = new Map(changes.map(({ after }) => [after.id, after]));
  const remaining = pending().flatMap((change) => {
    const published = pushed.get(change.after.id);
    if (!published) return [change];
    if (unchanged(published, change.after)) return [];
    return [{ before: published, after: change.after }];
  });
  localStorage.setItem(pendingKey, JSON.stringify(remaining));
  return overlay(merged, remaining);
}
