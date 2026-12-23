"use client";

import {
  Activity, ArrowDownToLine, ArrowRight, CalendarDays, ChevronRight, ClipboardList,
  History, House, Pencil, Plus, Scale, X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  cats, dayMs, dayTime, grams, kilos, parseWeight, shortDay, signedGrams, todayInShanghai,
  type CatId, type Draft, type WeighIn,
} from "./weight-diary";
import { WeightChart } from "./weight-chart";
import { configured, readDiary, legacyRows, saveRemote, deviceKey, rememberedDevice, login, logout, DeviceExpired } from "./storage";

type FilterCat = CatId | "all";
type Range = 30 | 90 | "all";
type Entry = { cat: CatId; record?: WeighIn; draft?: WeighIn };
const ranges = [{ id: 30, name: "近 30 天" }, { id: 90, name: "近 90 天" }, { id: "all", name: "全部" }] as const;
const sortNewest = (a: WeighIn, b: WeighIn) => b.day.localeCompare(a.day) || b.id.localeCompare(a.id);
const catInfo = (cat: CatId) => cats.find(({ id }) => id === cat)!;

function CatBadge({ cat, className = "" }: { cat: CatId; className?: string }) {
  return <span className={`cat-badge ${catInfo(cat).color} ${className}`} aria-hidden="true">
    <img className="cat-avatar" src={`./${cat}-avatar.jpg`} alt="" />
  </span>;
}

function displayDate(day: string) {
  return `${day.slice(0, 4)} 年 ${Number(day.slice(5, 7))} 月 ${Number(day.slice(8, 10))} 日`;
}

function downloadRecords(records: WeighIn[]) {
  const csvText = (value: string) => {
    const safe = /^\s*[=+@-]/.test(value) || /^[\t\r]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const rows = records.map(({ cat, day, weightMg, note }) =>
    [day, csvText(catInfo(cat).name), grams(weightMg), csvText(note)].join(","),
  );
  const url = URL.createObjectURL(new Blob(["\uFEFF日期,猫咪,体重(g),备注\r\n", rows.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `猫咪体重记录-${todayInShanghai()}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Diary() {
  const [records, setRecords] = useState<WeighIn[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [view, setView] = useState<"overview" | "history">("overview");
  const [focusCat, setFocusCat] = useState<CatId>("dami");
  const [range, setRange] = useState<Range>("all");
  const [filterCat, setFilterCat] = useState<FilterCat>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editor, setEditor] = useState<Entry | null>(null);
  const [notice, setNotice] = useState("");
  const [device, setDevice] = useState(rememberedDevice);
  const [signIn, setSignIn] = useState(!device);
  const [pendingEditor, setPendingEditor] = useState<Entry | null>(null);
  const [expired, setExpired] = useState(false);
  const [legacy, setLegacy] = useState<WeighIn[]>([]);
  const confirmed = useRef(false);
  const writing = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    let disposed = false;
    let active: AbortController | undefined;
    let timer: number;
    async function refresh() {
      window.clearTimeout(timer);
      if (document.hidden || disposed || writing.current || active) return;
      const version = revision.current;
      active = new AbortController();
      let delay = 5000;
      try {
        const result = await readDiary(active.signal);
        if (disposed || version !== revision.current || active.signal.aborted) return;
        setRecords(result.rows.toSorted(sortNewest));
        if (!result.warning) {
          confirmed.current = true;
          setLegacy(legacyRows(result.rows));
        }
        setLoadError(result.warning);
        delay = result.delay;
      } catch (error) {
        if (!disposed && !active.signal.aborted && version === revision.current) setLoadError(error instanceof Error ? error.message : "云端读取失败");
      } finally {
        active = undefined;
        if (!disposed) timer = window.setTimeout(refresh, delay);
      }
    }
    refresh();
    const events = ["focus", "online", "pageshow"];
    events.forEach(event => window.addEventListener(event, refresh));
    function visibility() {
      if (document.hidden) {
        window.clearTimeout(timer);
        active?.abort();
      } else {
        setLoadAttempt(count => count + 1);
      }
    }
    document.addEventListener("visibilitychange", visibility);
    return () => {
      disposed = true;
      active?.abort();
      window.clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, refresh));
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [loadAttempt]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const today = todayInShanghai();
  const todayTime = dayTime(today);
  const startTime = range === "all" ? undefined : todayTime - (range - 1) * dayMs;
  const current = records?.filter(({ cat }) => cat === focusCat) ?? [];
  const latest = current[0];
  const previous = current[1];
  const displayRows = current.filter(({ day }) => startTime === undefined || dayTime(day) >= startTime).toReversed();
  const selectedWeights = displayRows.map(({ weightMg }) => weightMg);
  const intervalChange = selectedWeights.length > 1 ? selectedWeights.at(-1)! - selectedWeights[0] : null;
  const between = latest && previous ? Math.round((dayTime(latest.day) - dayTime(previous.day)) / dayMs) : 0;
  const history = records?.filter(({ cat, day }) =>
    (filterCat === "all" || cat === filterCat) && (!from || day >= from) && (!to || day <= to),
  ) ?? [];

  function navigate(next: "overview" | "history", cat: FilterCat = "all") {
    setView(next);
    if (next === "history") {
      setFilterCat(cat);
      setFrom("");
      setTo("");
    }
    window.scrollTo({ top: 0 });
  }

  function selectCat(cat: CatId) {
    setFocusCat(cat);
    setRange("all");
    window.scrollTo({ top: 0 });
  }

  useEffect(() => {
    function syncDevice(event: StorageEvent) {
      if (event.key !== deviceKey && event.key !== null) return;
      const next = rememberedDevice();
      setDevice(next);
      if (next) {
        setSignIn(false);
        setExpired(false);
        setPendingEditor(null);
      }
    }
    window.addEventListener("storage", syncDevice);
    return () => window.removeEventListener("storage", syncDevice);
  }, []);

  function begin(entry: Entry) {
    if (device) setEditor(entry);
    else { setPendingEditor(entry); setSignIn(true); }
  }

  function remember(value: string) {
    try {
      localStorage.setItem(deviceKey, value);
      setNotice("已登录，以后这台设备无需再输密码");
    } catch { setNotice("设备存储不可用，本次登录仅在当前页面有效"); }
    setDevice(value);
    setExpired(false);
    setSignIn(false);
    if (pendingEditor) setEditor(pendingEditor);
    setPendingEditor(null);
  }

  function forget() {
    setDevice("");
    try { if (rememberedDevice() === device) localStorage.removeItem(deviceKey); } catch {}
  }

  async function signOut() {
    forget();
    try { await logout(device); setNotice("已退出这台设备"); }
    catch { setNotice("已在本机退出，未能确认服务器撤销授权"); }
  }

  async function save(draft: Draft, id: string, edit?: WeighIn) {
    if (writing.current) return;
    writing.current = true;
    revision.current++;
    try {
      const rows = await saveRemote(device, {id, ...draft}, edit ?? null);
      confirmed.current = true;
      setRecords(rows.toSorted(sortNewest));
      setLoadError("");
      setEditor(null);
      setNotice("已保存到云端");
    } catch (error) {
      if (error instanceof DeviceExpired) {
        forget();
        setExpired(true);
        setSignIn(true);
      }
      throw error;
    } finally {
      writing.current = false;
      setLoadAttempt(count => count + 1);
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="topbar">
          <button className="brand" onClick={() => { setFocusCat("dami"); setRange("all"); navigate("overview"); }}>
            <CatBadge cat="dami" /><span>大咪体重日记</span>
          </button>
          <nav className="top-nav" aria-label="主导航">
            <button aria-current={view === "overview" ? "page" : undefined} onClick={() => navigate("overview")}>
              <House size={16} />概览
            </button>
            <button aria-current={view === "history" ? "page" : undefined} onClick={() => navigate("history")}>
              <History size={17} />历史记录
            </button>
          </nav>
          <span className="private-label">公开日记</span>
        </div>
      </header>

      <main className="diary-main">
        <section className="page-heading">
          <div>
            <h1>{view === "history" ? "历史记录" : `${catInfo(focusCat).name}的体重`}</h1>
            {view === "overview" && <p className="heading-date"><CalendarDays size={15} />{displayDate(today)}</p>}
          </div>
          <button className="primary-button add-button" disabled={!records || !configured} onClick={() => begin({ cat: view === "overview" ? focusCat : "dami" })}>
            <Plus size={19} />记体重
          </button>
        </section>

        {legacy.length > 0 && <details className="panel"><summary>旧版还有 {legacy.length} 笔与云端不一致，展开核对</summary>
          <Records rows={legacy} onEdit={row => {
            const record = records?.find(r => r.id === row.id || (r.cat === row.cat && r.day === row.day));
            begin({cat: row.cat, record, draft: row});
          }}/></details>}
        {!configured && <p role="status">家庭同步尚未启用，当前仅供查看。</p>}
        {loadError && <section className="panel loading-panel" role="alert">
          <p>{loadError}{records && confirmed.current && " 当前列表可能已过期。"}</p>
          <button className="outline-button" onClick={() => setLoadAttempt(count => count + 1)}>重新加载</button>
        </section>}
        {!records ? (loadError ? null : <section className="panel loading-panel" aria-busy="true">正在加载称重记录…</section>) :
          view === "overview" ? <>
            <div className="dashboard-grid">
              <section className="weight-card panel" aria-label="最新体重">
                <div className="weight-card-top"><CatBadge cat={focusCat} className="large-badge" /><Scale size={21} strokeWidth={1.6} /></div>
                <p className="weight-label">最近一次称重</p>
                <div className="main-weight">{latest ? kilos(latest.weightMg) : "—"}{latest && <span>kg</span>}</div>
                {latest && <p className="recorded-date"><CalendarDays size={15} />{displayDate(latest.day)}</p>}
                <div className="change-row">
                  {latest && previous ? <>
                    <span className="change-amount">{signedGrams(latest.weightMg - previous.weightMg)}</span>
                    <div><strong>与上次相比</strong><span>间隔 {between} 天</span></div>
                  </> : <div><strong>{latest ? "目前只有一笔记录" : "还没有称重记录"}</strong></div>}
                </div>
              </section>

              <section className="panel trend-panel" aria-labelledby="trend-title">
                <div className="panel-heading">
                  <h2 id="trend-title"><Activity size={20} />体重趋势 <span className="chart-unit">kg</span></h2>
                  <div className="segments" role="group" aria-label="统计时间范围">
                    {ranges.map(({ id, name }) =>
                      <button key={id} aria-pressed={range === id} onClick={() => setRange(id)}>{name}</button>,
                    )}
                  </div>
                </div>
                <WeightChart key={`${focusCat}-${range}`} rows={displayRows} start={startTime} end={startTime === undefined ? undefined : todayTime} />
                <dl className="statistics">
                  <div><dt>区间增减</dt><dd>{intervalChange === null ? "—" : signedGrams(intervalChange)}</dd></div>
                  <div><dt>最低</dt><dd>{selectedWeights.length ? `${kilos(Math.min(...selectedWeights))} kg` : "—"}</dd></div>
                  <div><dt>最高</dt><dd>{selectedWeights.length ? `${kilos(Math.max(...selectedWeights))} kg` : "—"}</dd></div>
                  <div><dt>称重次数</dt><dd>{displayRows.length}<span> 次</span></dd></div>
                </dl>
              </section>
            </div>

            <section className="other-section" aria-labelledby="other-title">
              <h2 id="other-title">其他猫咪</h2>
              <div className="cat-grid">
                {cats.filter(({ id }) => id !== focusCat).map(({ id, name }) => {
                  const last = records.find(({ cat }) => cat === id);
                  return <button className="panel cat-card" key={id} onClick={() => selectCat(id)}>
                    <CatBadge cat={id} />
                    <span className="cat-card-info"><strong>{name}</strong><span>{last ? `${shortDay(last.day)} 称重` : "暂无记录"}</span></span>
                    <span className="cat-card-weight">{last ? <>{kilos(last.weightMg)} <small>kg</small></> : "—"}</span>
                    <ChevronRight size={17} className="cat-card-chevron" aria-hidden="true" />
                  </button>;
                })}
              </div>
            </section>

            <section className="panel history-panel" aria-labelledby="recent-title">
              <div className="panel-heading">
                <h2 id="recent-title"><ClipboardList size={19} />{catInfo(focusCat).name}的近期记录</h2>
                <button className="text-button" onClick={() => navigate("history", focusCat)}>全部记录 <ArrowRight size={16} /></button>
              </div>
              <Records rows={current.slice(0, 5)} onEdit={(record) => begin({ cat: record.cat, record })} />
            </section>
          </> : <section className="panel history-panel full-history" aria-labelledby="all-records-title">
            <div className="panel-heading">
              <h2 id="all-records-title"><ClipboardList size={19} />称重记录 <span className="record-count">{history.length} 笔</span></h2>
              <div className="history-actions">
              <button className="outline-button" onClick={() => device ? signOut() : setSignIn(true)}>{device ? "退出本机登录" : "家庭登录"}</button>
              <button className="outline-button" disabled={!records.length} onClick={() => downloadRecords(records)}>
                <ArrowDownToLine size={17} />导出全部 CSV
              </button>
              </div>
            </div>
            <div className="history-filters">
              <label>猫咪<select value={filterCat} onChange={(event) => setFilterCat(event.target.value as FilterCat)}>
                <option value="all">全部猫咪</option>{cats.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select></label>
              <label>开始日期<input type="date" value={from} max={to || today} onChange={(event) => setFrom(event.target.value)} /></label>
              <label>结束日期<input type="date" value={to} min={from || undefined} max={today} onChange={(event) => setTo(event.target.value)} /></label>
            </div>
            <Records rows={history} onEdit={(record) => begin({ cat: record.cat, record })} />
          </section>}
      </main>

      {notice && <div className="toast" role="status">{notice}</div>}
      {editor && <Editor entry={editor} close={() => setEditor(null)} save={save} />}
      {signIn && <FamilyLogin expired={expired} editing={!!editor} done={remember}
        skip={() => {setSignIn(false); setPendingEditor(null);}} />}
    </>
  );
}

function FamilyLogin({expired,editing,done,skip}: {
  expired:boolean; editing:boolean; done:(device:string)=>void; skip:()=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [working,setWorking] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {dialog.current?.showModal();}, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    const password = String(new FormData(event.currentTarget).get("family-password") ?? "");
    setWorking(true);
    setError("");
    try { done(await login(password)); }
    catch (e) { setError(e instanceof Error ? e.message : "登录失败，请重试。"); }
    finally { setWorking(false); }
  }
  return <dialog ref={dialog} className="entry-dialog" aria-labelledby="family-title"
    onCancel={event=>{event.preventDefault(); if (!working) skip();}}>
    <div className="dialog-content">
      <div className="panel-heading"><h2 id="family-title"><CatBadge cat="dami"/>家庭登录</h2></div>
      <p className="sync-help">{expired ? "本机授权已失效，请重新登录。" : "登录一次，这台设备以后打开日记、记录或修改体重都不用再输密码。"}</p>
      <form onSubmit={submit}>
        <label>家庭密码<input name="family-password" type="password" required autoComplete="current-password" disabled={working}/>
          <small>仅在自己的设备上登录。记录和备注公开可见。</small>
        </label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="outline-button" disabled={working} onClick={skip}>{editing ? "返回表单" : "只查看"}</button>
          <button type="submit" className="primary-button" disabled={working}>{working ? "正在登录…" : "登录并记住"}</button>
        </div>
      </form>
    </div>
  </dialog>;
}

function Records({ rows, onEdit }: { rows: WeighIn[]; onEdit: (record: WeighIn) => void }) {
  if (!rows.length) return <div className="records-empty">这里还没有称重记录。</div>;
  return <table className="records-table">
    <thead><tr><th scope="col">日期</th><th scope="col">猫咪</th><th scope="col">体重</th><th scope="col" className="note-column">备注</th><th scope="col"><span className="visually-hidden">操作</span></th></tr></thead>
    <tbody>{rows.map((record) => <tr key={record.id}>
      <td><time dateTime={record.day}>{record.day}</time></td>
      <td>{catInfo(record.cat).name}{record.note && <span className="mobile-note">{record.note}</span>}</td>
      <td className="table-weight">{grams(record.weightMg)} <small>g</small></td>
      <td className="note-column">{record.note || "—"}</td>
      <td><button disabled={!configured} className="icon-button edit-button" title="修改记录" aria-label={`修改 ${record.day} ${catInfo(record.cat).name}的记录`} onClick={() => onEdit(record)}><Pencil size={16} /></button></td>
    </tr>)}</tbody>
  </table>;
}

function Editor({ entry, close, save }: {
  entry: Entry; close: () => void; save: (draft: Draft, id: string, edit?: WeighIn) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const record = entry.draft ?? entry.record;
  const [id] = useState(() => entry.record?.id ?? entry.draft?.id ?? crypto.randomUUID());
  const [primary, setPrimary] = useState<CatId>(entry.cat);
  const [day, setDay] = useState(record?.day ?? todayInShanghai());
  const [weight, setWeight] = useState(record ? grams(record.weightMg) : "");
  const [unit, setUnit] = useState<"g" | "kg">("g");
  const [note, setNote] = useState(record?.note ?? "");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setError("");
    const weightMg = parseWeight(weight, unit);
    if (weightMg === null) {
      setError("请检查体重，可填写 3600 或 3.6kg。");
      return;
    }
    setWorking(true);
    try { await save({ cat: primary, day, weightMg, note: note.trim() }, id, entry.record); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败，请重试。"); }
    finally { setWorking(false); }
  }

  return <dialog className="entry-dialog" ref={dialog} aria-labelledby="entry-title"
    onCancel={(event) => { event.preventDefault(); if (!working) close(); }}
    onClick={(event) => { if (event.target === dialog.current && !working) close(); }}>
    <div className="dialog-content">
      <div className="panel-heading"><h2 id="entry-title"><Scale size={20} />{record ? "修改称重" : "记体重"}</h2>
        <button className="icon-button" type="button" aria-label="关闭" disabled={working} onClick={close}><X size={21} /></button>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={working}>
          <div className="entry-pair">
            <label>猫咪<select value={primary} onChange={(event) => setPrimary(event.target.value as CatId)}>
              {cats.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <label>称重日期<input type="date" value={day} max={todayInShanghai()} required onChange={(event) => setDay(event.target.value)} /></label>
          </div>
          <div className="weight-field">
            <label htmlFor="entry-weight">体重</label>
            <div className="weight-input-group">
              <input id="entry-weight" type="text" autoFocus inputMode="decimal" autoComplete="off"
                placeholder={unit === "kg" ? "例如 3.6" : "例如 3600"} required maxLength={24}
                value={weight} onChange={(event) => setWeight(event.target.value)} />
              <select aria-label="体重单位" value={unit} onChange={(event) => setUnit(event.target.value as "g" | "kg")}>
                <option value="g">g</option><option value="kg">kg</option>
              </select>
            </div>
          </div>
          <label>备注 <small>选填</small><textarea rows={2} maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="outline-button" disabled={working} onClick={close}>取消</button>
          <button type="submit" className="primary-button" disabled={working}>{working ? "正在保存…" : "保存到云端"}</button>
        </div>
      </form>
    </div>
  </dialog>;
}

