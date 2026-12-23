import { cats, validDay, type WeighIn } from "./weight-diary";

type Change = { before: WeighIn | null; after: WeighIn };
const pendingKey = "springmirage.dami-diary.pending.v1";
const cachedKey = "springmirage.dami-diary.last-shared.v1";
const api: string = "https://wowclaw.games/dami/api/records";
export const configured = Boolean(api);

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
    !Number.isSafeInteger(row.weightMg) || row.weightMg <= 0 || row.weightMg > 50000000 ||
    typeof row.note !== "string" || Array.from(row.note).length > 240) ||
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

export async function readDiary(signal: AbortSignal) {
  const response = await timedFetch(api, 12000,
    {signal, cache:"no-store", credentials:"omit", redirect:"error"}).catch(() => {throw new Error("暂时无法连接云端，请检查网络。");});
  if (!response.ok) throw new Error("云端暂时无法读取，请稍后重试。");
  const rows: WeighIn[] = await response.json();
  validate(rows);
  return {rows, warning:"", delay: 5000};
}

export const deviceKey = "springmirage.dami-diary.device.v1";
export function rememberedDevice() {
  try { return localStorage.getItem(deviceKey) || ""; } catch { return ""; }
}
export class DeviceExpired extends Error {}

async function post(body: object) {
  const response = await timedFetch(api, 18000, {
    method:"POST", redirect:"error", cache:"no-store", credentials:"omit",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body)
  }).catch(() => {throw new Error("没有收到云端确认，请先核对记录再重试。");});
  if (response.status === 429) throw new Error("尝试次数过多，请稍后再试。");
  return response;
}

export async function login(password: string) {
  const response = await post({action:"login",password});
  if (response.status === 401) throw new Error("家庭密码错误，请重新输入。");
  if (!response.ok) throw new Error("暂时无法登录，请稍后重试。");
  const {device} = await response.json();
  if (typeof device !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(device)) throw new Error("未收到设备授权，请重试。");
  return device;
}

export async function logout(device: string) {
  const response = await post({action:"logout",device});
  if (!response.ok) throw new Error("设备授权未撤销");
}

export async function saveRemote(device: string, after: WeighIn, before: WeighIn | null) {
  if (!device) throw new DeviceExpired("请先登录。");
  const response = await post({device, before, after});
  if (response.status === 401) throw new DeviceExpired("授权已失效，重新登录后可继续保存。");
  if (response.status === 409) throw new Error("其他设备已修改此记录或当天已有记录，请关闭后核对。");
  if (response.status === 422 || response.status === 400) throw new Error("请检查日期、体重和备注后重试。");
  if (!response.ok) throw new Error("保存失败，请稍后重试。");
  const rows: WeighIn[] = await response.json();
  validate(rows);
  if (!unchanged(rows.find(row => row.id === after.id), after)) throw new Error("云端未确认这笔记录，请重新核对。");
  return rows;
}
