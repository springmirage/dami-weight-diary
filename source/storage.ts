import { cats, validDay, type WeighIn } from "./weight-diary";

type Change = { before: WeighIn | null; after: WeighIn };
const pendingKey = "springmirage.dami-diary.pending.v1";
const cachedKey = "springmirage.dami-diary.last-shared.v1";
const api = "https://api.github.com/repos/springmirage/dami-weight-diary/contents/records.json";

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


function unchanged(a: WeighIn | undefined, b: WeighIn | null) {
  return b === null ? a === undefined : !!a && a.id === b.id && a.cat === b.cat &&
    a.day === b.day && a.weightMg === b.weightMg && a.note === b.note;
}


function validate(rows: WeighIn[]) {
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== "string" || !row.id ||
    !cats.some(cat => cat.id === row.cat) || !validDay(row.day) ||
    !Number.isSafeInteger(row.weightMg) || row.weightMg <= 0 || typeof row.note !== "string") ||
    new Set(rows.map(row => row.id)).size !== rows.length ||
    new Set(rows.map(row => row.cat + "/" + row.day)).size !== rows.length)
    throw new Error("云端数据格式异常或存在重复记录，请先核对。");
}

// Old versions used random IDs. Match imported entries by their actual fields.
export function legacyRows(rows: WeighIn[]) {
  try {
    const edits: Change[] = JSON.parse(localStorage.getItem(pendingKey) || "[]");
    const remaining = edits.filter(({after}) => !rows.some(row =>
      unchanged({...row, id: after.id}, after) ||
      (row.id === "nuomi-2026-12-14" && row.note === "自己站体重秤上的" &&
       after.note === "站体重秤上的" && unchanged({...row, id: after.id, note: after.note}, after))));
    if (edits.length && !remaining.length) localStorage.removeItem(pendingKey);
    localStorage.removeItem(cachedKey);
    return remaining.map(edit => edit.after);
  } catch { return []; }
}

function headers(token: string) {
  return {Accept: "application/vnd.github+json", ...(token ? {Authorization: "Bearer " + token} : {})};
}

export async function readDiary(token: string, signal: AbortSignal, allowSnapshot: boolean) {
  try { return {...await loadRecords(token, signal), warning: ""}; }
  catch (error) {
    if (signal.aborted || token || !allowSnapshot) throw error;
    // Only bootstrap an empty view. Never replace an existing API result with a delayed snapshot.
    for (const url of ["./records.json", "https://raw.githubusercontent.com/springmirage/dami-weight-diary/main/records.json"]) {
      try {
        const response = await timedFetch(url + "?v=" + Date.now(), 8000, {cache:"no-store", signal});
        if (!response.ok) continue;
        const rows: WeighIn[] = await response.json();
        validate(rows);
        return {rows, delay: 90000, warning: "正在显示网站已发布的记录，更新可能延迟。"};
      } catch { if (signal.aborted) throw error; }
    }
    throw error;
  }
}

export async function loadRecords(token: string, signal?: AbortSignal) {
  const res = await timedFetch(api + "?ref=main", 12000, {headers: headers(token), cache: "no-store", signal})
    .catch(() => { throw new Error("无法连接 GitHub，请检查网络后重试。"); });
  if (res.status === 401) throw new Error("令牌无效或已过期，请重新授权。");
  if (res.status === 429 || res.headers.get("x-ratelimit-remaining") === "0" && !res.ok)
    throw new Error("GitHub 访问频率受限，请稍后重试或使用令牌。");
  if (!res.ok) throw new Error("云端读取失败，请检查仓库权限后重试。");
  const {sha, content} = await res.json();
  if (!sha || !content) throw new Error("云端记录不完整。");
  const rows: WeighIn[] = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(
    Uint8Array.from(atob(content), c => c.charCodeAt(0))));
  validate(rows);
  const left = Number(res.headers.get("x-ratelimit-remaining") ?? 60);
  const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
  const delay = token ? 5000 : Math.max(75000, (reset - Date.now()) / Math.max(1, left - 4));
  return {sha, rows, delay};
}

export async function saveRemote(token: string, after: WeighIn, before: WeighIn | null) {
  if (!token) throw new Error("请输入 GitHub 令牌。");
  for (let attempt = 0; attempt < 3; attempt++) {
    const {sha, rows} = await loadRecords(token);
    const current = rows.find(row => row.id === after.id);
    if (unchanged(current, after)) return rows;
    if (!unchanged(current, before)) throw new Error("其他设备已修改此记录，请关闭后重新打开最新记录。");
    if (rows.some(row => row.id !== after.id && row.cat === after.cat && row.day === after.day))
      throw new Error("云端已有这只猫当天的记录，请在历史记录中修改。");
    const merged = current ? rows.map(row => row.id === after.id ? after : row) : [...rows, after];
    validate(merged);
    const bytes = new TextEncoder().encode(JSON.stringify(merged, null, 2) + "\n");
    const content = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
    const res = await timedFetch(api, 18000, {
      method: "PUT", headers: {...headers(token), "Content-Type":"application/json"},
      body: JSON.stringify({branch:"main", message:"更新猫咪称重记录", sha, content}),
    }).catch(() => {throw new Error("未收到保存确认，请核对云端记录后重试。");});
    if (res.ok) return merged;
    if (res.status !== 409) throw new Error("保存失败，请检查令牌有效期及此仓库的 Contents 读写权限。");
  }
  throw new Error("其他设备正在更新，请稍后重试。");
}
