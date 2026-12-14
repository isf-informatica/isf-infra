import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Topbar from '../../components/common/Topbar'
import {
  getDataMeta, getDataSummary, getDatasets, saveDataset, removeDataset,
  getRetention, setRetention, previewRetention, purgeRetention, runAllRetention,
  getBackups, createBackup, downloadBackup, getRequests, createRequest, updateRequest, getDataAudit,
} from '../../api/dataManagement'

/* Data Management — secure data collection, retention, backup & governance.
   Same ink / cream tokens as the rest of the app. */
const INK = '#1A1A18'
const C = {
  bgApp: '#E8E8E3', surface: '#FFFFFF', surfaceAlt: '#F2F2EE', border: INK + '1F', borderStrong: INK + '3D',
  textPrimary: INK, textSecondary: '#5C5C57', textMuted: '#8A8A85', brandFrom: INK, brandTo: '#3A3A36',
  success: '#17B26A', successBg: '#ECFDF5', danger: '#B5322A', dangerBg: '#FBEAE9', warning: '#8A6816', warningBg: '#FBF3E0',
  accent: '#0F766E', accentBg: '#F0FDFA',
}
const CLS = {
  Public: { color: '#2F6B45', bg: '#EAF3EC' }, Internal: { color: '#1D4ED8', bg: '#EFF6FF' },
  Confidential: { color: '#C2410C', bg: '#FFF1E8' }, Restricted: { color: '#B5322A', bg: '#FBEAE9' },
}
const REQ_STATUS = {
  open: { label: 'Open', color: '#1D4ED8', bg: '#EFF6FF' }, in_progress: { label: 'In progress', color: '#8A6816', bg: '#FBF3E0' },
  completed: { label: 'Completed', color: '#2F6B45', bg: '#EAF3EC' }, rejected: { label: 'Rejected', color: '#5C5C57', bg: '#F2F2EE' },
}
const TABS = [
  ['overview', 'Overview', 'ti-layout-dashboard'], ['register', 'Data register', 'ti-database'],
  ['retention', 'Retention', 'ti-hourglass'], ['backups', 'Backups', 'ti-cloud-upload'],
  ['requests', 'Data requests', 'ti-user-shield'], ['audit', 'Audit log', 'ti-list-search'],
]
const fmtBytes = (n) => !n ? '0 B' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`
const fmtDate = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
const errMsg = (e) => e?.response?.data?.detail || e?.message || 'Something went wrong'

const Card = ({ children, className = '', style = {} }) => (
  <div className={`rounded-2xl ${className}`} style={{ background: C.surface, border: `1px solid ${C.border}`, ...style }}>{children}</div>
)
const Pill = ({ meta, children }) => (
  <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ background: meta.bg, color: meta.color }}>{children}</span>
)
const Btn = ({ children, onClick, primary, danger, disabled, icon }) => (
  <button onClick={onClick} disabled={disabled}
    className="text-[12.5px] font-semibold px-3.5 py-2 rounded-xl cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
    style={{
      background: primary ? C.textPrimary : danger ? C.dangerBg : C.surface, color: primary ? '#fff' : danger ? C.danger : C.textPrimary,
      border: `1px solid ${primary ? C.textPrimary : danger ? '#F6C3BE' : C.border}`, opacity: disabled ? 0.5 : 1,
    }}>
    {icon && <i className={`ti ${icon}`} aria-hidden="true"></i>}{children}
  </button>
)
const Field = ({ label, children }) => (
  <label className="block mb-3"><span className="block text-[11.5px] font-semibold mb-1" style={{ color: C.textSecondary }}>{label}</span>{children}</label>
)
const inputCls = 'w-full text-[13px] px-3 py-2 rounded-lg outline-none'
const inputSt = { border: `1px solid ${C.border}`, background: C.surface, color: C.textPrimary }
const Th = ({ children, right }) => <th className={`${right ? 'text-right' : 'text-left'} font-medium px-4 py-2.5`}>{children}</th>

function Modal({ title, onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(26,26,24,0.4)' }} onClick={onClose}>
      <div className="w-full max-w-[560px] max-h-[90vh] overflow-y-auto rounded-2xl p-6" style={{ background: C.surface }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div className="text-[15px] font-bold" style={{ color: C.textPrimary }}>{title}</div>
          <button onClick={onClose} className="w-8 h-8 rounded-full cursor-pointer" style={{ border: `1px solid ${C.border}`, background: C.surface }} aria-label="Close"><i className="ti ti-x" aria-hidden="true"></i></button>
        </div>
        {children}
        {footer && <div className="flex justify-end gap-2 mt-4">{footer}</div>}
      </div>
    </div>
  )
}

/* ───────────── Overview ───────────── */
function Overview({ sum, go }) {
  if (!sum) return null
  const kpi = [
    ['Datasets registered', sum.datasets, `${sum.piiDatasets} hold personal data`, 'ti-database', 'register'],
    ['Retention rules', `${sum.retentionEnabled}/${sum.retentionRules}`, `${(sum.rowsDue || 0).toLocaleString('en-IN')} rows past retention`, 'ti-hourglass', 'retention'],
    ['Last backup', sum.lastBackup ? fmtDate(sum.lastBackup.at) : 'Never', sum.lastBackup ? `${fmtBytes(sum.lastBackup.size)} · ${sum.lastBackup.location}` : 'Create the first backup', 'ti-cloud-upload', 'backups'],
    ['Open data requests', sum.openRequests, sum.overdueRequests ? `${sum.overdueRequests} overdue` : 'None overdue', 'ti-user-shield', 'requests'],
  ]
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpi.map(([l, v, n, ic, t]) => (
          <Card key={l} className="p-5 cursor-pointer" style={{ borderTop: `3px solid ${C.accent}` }}>
            <div onClick={() => go(t)}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-[12px] font-medium" style={{ color: C.textSecondary }}>{l}</span>
                <i className={`ti ${ic} text-[17px]`} style={{ color: C.accent }} aria-hidden="true"></i>
              </div>
              <div className="text-[24px] font-semibold leading-tight" style={{ color: C.textPrimary }}>{v}</div>
              <div className="text-[12px] mt-2" style={{ color: (t === 'requests' && sum.overdueRequests) ? C.danger : C.textSecondary }}>{n}</div>
            </div>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        <Card className="p-5">
          <div className="text-[13px] font-bold mb-4" style={{ color: C.textPrimary }}>Data classification</div>
          {Object.entries(sum.classification || {}).map(([k, n]) => (
            <div key={k} className="flex items-center gap-3 text-[12.5px] mb-3">
              <span className="w-24"><Pill meta={CLS[k] || CLS.Internal}>{k}</Pill></span>
              <div className="flex-1 h-2.5 rounded-full" style={{ background: C.surfaceAlt }}>
                <div className="h-2.5 rounded-full" style={{ width: `${sum.datasets ? (n / sum.datasets) * 100 : 0}%`, background: (CLS[k] || CLS.Internal).color }} />
              </div>
              <span className="w-6 text-right tabular-nums font-semibold" style={{ color: C.textPrimary }}>{n}</span>
            </div>
          ))}
        </Card>
        <Card className="p-5">
          <div className="text-[13px] font-bold mb-3" style={{ color: C.textPrimary }}>How data is governed</div>
          {[
            ['ti-lock', 'Collection', 'Every dataset records its purpose, legal basis and owner before data is collected.'],
            ['ti-hourglass', 'Retention', 'Logs and personal data are purged after their retention period — always previewed first.'],
            ['ti-cloud-upload', 'Backup', 'Point-in-time backups with SHA-256 checksum; copied to cloud storage when configured.'],
            ['ti-user-shield', 'Rights', `Access, correction and erasure requests tracked against a 30-day deadline (DPDP Act 2023).`],
          ].map(([ic, t, d]) => (
            <div key={t} className="flex gap-3 py-2" style={{ borderTop: `1px solid ${C.border}` }}>
              <i className={`ti ${ic} text-[18px] mt-0.5`} style={{ color: C.accent }} aria-hidden="true"></i>
              <div><div className="text-[12.5px] font-semibold" style={{ color: C.textPrimary }}>{t}</div><div className="text-[12px]" style={{ color: C.textSecondary }}>{d}</div></div>
            </div>
          ))}
        </Card>
      </div>
    </>
  )
}

/* ───────────── Data register ───────────── */
const EMPTY_DS = { name: '', description: '', owner: '', category: '', classification: 'Internal', pii: false, purpose: '', legalBasis: 'Legitimate use', storage: '', retentionKey: '' }

function Register({ meta, toast }) {
  const [rows, setRows] = useState(null)
  const [edit, setEdit] = useState(null)
  const [q, setQ] = useState('')
  const load = useCallback(() => getDatasets().then(setRows).catch(e => toast(errMsg(e), true)), [toast])
  useEffect(() => { load() }, [load])

  const save = async () => {
    try { await saveDataset({ ...edit, retentionKey: edit.retentionKey || null }); setEdit(null); toast('Dataset saved'); load() } catch (e) { toast(errMsg(e), true) }
  }
  const del = async (d) => {
    if (!window.confirm(`Remove "${d.name}" from the register? (The data itself is not deleted.)`)) return
    try { await removeDataset(d.id); toast('Removed from register'); load() } catch (e) { toast(errMsg(e), true) }
  }
  const shown = (rows || []).filter(d => !q || `${d.name} ${d.owner} ${d.category} ${d.purpose}`.toLowerCase().includes(q.toLowerCase()))
  const set = (k, v) => setEdit(p => ({ ...p, [k]: v }))

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5 flex-wrap" style={{ borderBottom: `1px solid ${C.border}` }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search datasets…" className="text-[12.5px] px-3 py-2 rounded-lg outline-none w-64" style={{ ...inputSt, background: C.surfaceAlt }} />
        <span className="ml-auto" />
        <Btn primary icon="ti-plus" onClick={() => setEdit({ ...EMPTY_DS })}>Add dataset</Btn>
      </div>
      <table className="w-full text-[12.5px]">
        <thead><tr style={{ color: C.textSecondary, background: C.surfaceAlt }}><Th>Dataset</Th><Th>Owner</Th><Th>Classification</Th><Th>Personal data</Th><Th>Legal basis</Th><Th>Retention</Th><Th right> </Th></tr></thead>
        <tbody>
          {shown.map(d => (
            <tr key={d.id} style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary }}>
              <td className="px-4 py-2.5"><div className="font-semibold">{d.name}</div><div className="text-[11.5px]" style={{ color: C.textSecondary }}>{d.purpose || d.description}</div></td>
              <td className="px-4 py-2.5">{d.owner || '—'}</td>
              <td className="px-4 py-2.5"><Pill meta={CLS[d.classification] || CLS.Internal}>{d.classification}</Pill></td>
              <td className="px-4 py-2.5" style={{ color: d.pii ? C.danger : C.textSecondary }}>{d.pii ? 'Yes' : 'No'}</td>
              <td className="px-4 py-2.5">{d.legalBasis}</td>
              <td className="px-4 py-2.5" style={{ color: C.textSecondary }}>{d.retention || '—'}</td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                <button className="cursor-pointer bg-transparent border-none mr-2" onClick={() => setEdit({ ...EMPTY_DS, ...d, retentionKey: d.retentionKey || '' })} aria-label="Edit"><i className="ti ti-pencil" aria-hidden="true"></i></button>
                <button className="cursor-pointer bg-transparent border-none" style={{ color: C.danger }} onClick={() => del(d)} aria-label="Remove"><i className="ti ti-trash" aria-hidden="true"></i></button>
              </td>
            </tr>
          ))}
          {rows && !shown.length && <tr><td colSpan={7} className="px-4 py-7 text-center" style={{ color: C.textSecondary }}>No datasets</td></tr>}
          {!rows && <tr><td colSpan={7} className="px-4 py-7 text-center" style={{ color: C.textSecondary }}>Loading…</td></tr>}
        </tbody>
      </table>
      {edit && (
        <Modal title={edit.id ? 'Edit dataset' : 'Add dataset'} onClose={() => setEdit(null)}
          footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn primary disabled={!edit.name.trim()} onClick={save}>Save</Btn></>}>
          <Field label="Name"><input className={inputCls} style={inputSt} value={edit.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Volunteer attendance" /></Field>
          <Field label="What data it holds"><input className={inputCls} style={inputSt} value={edit.description} onChange={e => set('description', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Owner / department"><input className={inputCls} style={inputSt} value={edit.owner} onChange={e => set('owner', e.target.value)} /></Field>
            <Field label="Category"><input className={inputCls} style={inputSt} value={edit.category} onChange={e => set('category', e.target.value)} placeholder="Personal data, Logs…" /></Field>
            <Field label="Classification">
              <select className={inputCls} style={inputSt} value={edit.classification} onChange={e => set('classification', e.target.value)}>
                {(meta?.classifications || []).map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Legal basis">
              <select className={inputCls} style={inputSt} value={edit.legalBasis} onChange={e => set('legalBasis', e.target.value)}>
                {(meta?.legalBasis || []).map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Stored in"><input className={inputCls} style={inputSt} value={edit.storage} onChange={e => set('storage', e.target.value)} placeholder="Server DB, office server…" /></Field>
            <Field label="Retention rule">
              <select className={inputCls} style={inputSt} value={edit.retentionKey} onChange={e => set('retentionKey', e.target.value)}>
                <option value="">None</option>
                {(meta?.retention || []).map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Purpose of collection"><input className={inputCls} style={inputSt} value={edit.purpose} onChange={e => set('purpose', e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-[12.5px] cursor-pointer" style={{ color: C.textPrimary }}>
            <input type="checkbox" checked={!!edit.pii} onChange={e => set('pii', e.target.checked)} /> Contains personal data (names, phone, photos, IDs, location)
          </label>
        </Modal>
      )}
    </Card>
  )
}

/* ───────────── Retention ───────────── */
function Retention({ toast, onChange }) {
  const [rows, setRows] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const load = useCallback(() => getRetention().then(setRows).catch(e => toast(errMsg(e), true)), [toast])
  useEffect(() => { load() }, [load])

  const update = async (r, days, enabled) => {
    if (!days || days < 7) return toast('Minimum retention is 7 days', true)
    try { await setRetention(r.key, days, enabled); load(); onChange() } catch (e) { toast(errMsg(e), true) }
  }
  const doPreview = async (r) => {
    setBusy(r.key)
    try { setPreview({ ...r, ...(await previewRetention(r.key)) }) } catch (e) { toast(errMsg(e), true) } finally { setBusy('') }
  }
  const doPurge = async () => {
    setBusy(preview.key)
    try { const res = await purgeRetention(preview.key); toast(`${res.purged} rows purged`); setPreview(null); load(); onChange() } catch (e) { toast(errMsg(e), true) } finally { setBusy('') }
  }
  const runAll = async () => {
    if (!window.confirm('Purge all rows past retention for every rule marked "Auto"?')) return
    try { const res = await runAllRetention(); toast(`${res.total} rows purged`); load(); onChange() } catch (e) { toast(errMsg(e), true) }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5 flex-wrap" style={{ borderBottom: `1px solid ${C.border}` }}>
        <span className="text-[12.5px]" style={{ color: C.textSecondary }}>Rows older than the period are removed. Always preview first; "Auto" rules run on the nightly job or with "Run auto rules".</span>
        <span className="ml-auto" />
        <Btn icon="ti-player-play" onClick={runAll}>Run auto rules</Btn>
      </div>
      <table className="w-full text-[12.5px]">
        <thead><tr style={{ color: C.textSecondary, background: C.surfaceAlt }}><Th>Data</Th><Th>Category</Th><Th right>Rows</Th><Th right>Past retention</Th><Th>Keep for</Th><Th>Auto</Th><Th>Last run</Th><Th right> </Th></tr></thead>
        <tbody>
          {(rows || []).map(r => (
            <tr key={r.key} style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary, opacity: r.available ? 1 : 0.5 }}>
              <td className="px-4 py-2.5 font-semibold">{r.label}<div className="text-[11px] font-normal mono" style={{ color: C.textMuted }}>{r.table}</div></td>
              <td className="px-4 py-2.5" style={{ color: C.textSecondary }}>{r.category}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{r.rows ?? '—'}</td>
              <td className="px-4 py-2.5 text-right tabular-nums" style={{ color: r.due ? C.danger : C.textSecondary }}>{r.due ?? '—'}</td>
              <td className="px-4 py-2.5">
                <select className="text-[12.5px] px-2 py-1 rounded-lg" style={inputSt} value={r.days} onChange={e => update(r, +e.target.value, r.enabled)}>
                  {[...new Set([7, 30, 90, 180, 365, 730, 1095, r.days])].sort((a, b) => a - b).map(d => <option key={d} value={d}>{d} days</option>)}
                </select>
              </td>
              <td className="px-4 py-2.5"><input type="checkbox" checked={r.enabled} onChange={e => update(r, r.days, e.target.checked)} aria-label="Auto purge" /></td>
              <td className="px-4 py-2.5 text-[11.5px]" style={{ color: C.textSecondary }}>{r.lastRunAt ? `${fmtDate(r.lastRunAt)} · ${r.lastPurged}` : '—'}</td>
              <td className="px-4 py-2.5 text-right"><Btn disabled={!r.available || busy === r.key} onClick={() => doPreview(r)}>Preview</Btn></td>
            </tr>
          ))}
          {!rows && <tr><td colSpan={8} className="px-4 py-7 text-center" style={{ color: C.textSecondary }}>Loading…</td></tr>}
        </tbody>
      </table>
      {preview && (
        <Modal title={`Purge — ${preview.label}`} onClose={() => setPreview(null)}
          footer={<><Btn onClick={() => setPreview(null)}>Cancel</Btn><Btn danger disabled={!preview.due || busy === preview.key} icon="ti-trash" onClick={doPurge}>Purge {preview.due} rows</Btn></>}>
          <p className="text-[13px]" style={{ color: C.textPrimary }}>
            <b>{preview.due}</b> of {preview.rows} rows in <span className="mono">{preview.table}</span> are older than <b>{preview.days} days</b> and will be permanently deleted.
          </p>
          <p className="text-[12px] mt-2" style={{ color: C.textSecondary }}>Tip: create a backup first if you may need these records later. The purge is written to the audit log.</p>
        </Modal>
      )}
    </Card>
  )
}

/* ───────────── Backups ───────────── */
function Backups({ meta, toast, onChange }) {
  const [rows, setRows] = useState(null)
  const [groups, setGroups] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => getBackups().then(setRows).catch(e => toast(errMsg(e), true)), [toast])
  useEffect(() => { load() }, [load])
  const allGroups = meta?.backupGroups || []
  const sel = groups ?? allGroups.map(g => g.key)

  const run = async () => {
    setBusy(true)
    try { const b = await createBackup(sel, note); toast(`Backup ready — ${b.tables} tables, ${b.rows} rows`); setNote(''); load(); onChange() } catch (e) { toast(errMsg(e), true) } finally { setBusy(false) }
  }
  const dl = async (b) => { try { await downloadBackup(b) } catch (e) { toast(errMsg(e), true) } }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card className="p-5">
        <div className="text-[13px] font-bold mb-3" style={{ color: C.textPrimary }}>New backup</div>
        {allGroups.map(g => (
          <label key={g.key} className="flex items-start gap-2 text-[12.5px] mb-2.5 cursor-pointer" style={{ color: C.textPrimary }}>
            <input type="checkbox" className="mt-0.5" checked={sel.includes(g.key)} onChange={e => setGroups(e.target.checked ? [...sel, g.key] : sel.filter(x => x !== g.key))} />
            <span>{g.label}<span className="block text-[11px]" style={{ color: C.textMuted }}>{g.tables.length} tables</span></span>
          </label>
        ))}
        <Field label="Note (optional)"><input className={inputCls} style={inputSt} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Before Kumbh go-live" /></Field>
        <Btn primary icon="ti-cloud-upload" disabled={busy || !sel.length} onClick={run}>{busy ? 'Backing up…' : 'Create backup'}</Btn>
        <p className="text-[11px] mt-3" style={{ color: C.textMuted }}>Compressed JSON with SHA-256 checksum. Copied to cloud storage when S3 is configured on the server — otherwise download it and keep it safe.</p>
      </Card>
      <Card className="lg:col-span-2 overflow-hidden">
        <table className="w-full text-[12.5px]">
          <thead><tr style={{ color: C.textSecondary, background: C.surfaceAlt }}><Th>Backup</Th><Th right>Tables</Th><Th right>Rows</Th><Th right>Size</Th><Th>Stored</Th><Th right> </Th></tr></thead>
          <tbody>
            {(rows || []).map(b => (
              <tr key={b.id} style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary }}>
                <td className="px-4 py-2.5"><div className="font-semibold">{fmtDate(b.createdAt)}</div>
                  <div className="text-[11px]" style={{ color: C.textSecondary }}>{b.createdBy}{b.note ? ` · ${b.note}` : ''}</div>
                  <div className="text-[10.5px] mono" style={{ color: C.textMuted }} title={b.sha256}>sha256 {b.sha256?.slice(0, 16)}…</div></td>
                <td className="px-4 py-2.5 text-right tabular-nums">{b.tables}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{b.rows.toLocaleString('en-IN')}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmtBytes(b.size)}</td>
                <td className="px-4 py-2.5" style={{ color: C.textSecondary }}>{b.location}</td>
                <td className="px-4 py-2.5 text-right"><Btn icon="ti-download" disabled={!b.localAvailable && !b.location.includes('s3')} onClick={() => dl(b)}>Download</Btn></td>
              </tr>
            ))}
            {rows && !rows.length && <tr><td colSpan={6} className="px-4 py-7 text-center" style={{ color: C.textSecondary }}>No backups yet</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

/* ───────────── Data-principal requests ───────────── */
function Requests({ meta, toast, onChange }) {
  const [rows, setRows] = useState(null)
  const [datasets, setDatasets] = useState([])
  const [form, setForm] = useState(null)
  const [act, setAct] = useState(null)
  const load = useCallback(() => getRequests().then(setRows).catch(e => toast(errMsg(e), true)), [toast])
  useEffect(() => { load(); getDatasets().then(setDatasets).catch(() => {}) }, [load])

  const create = async () => {
    try { const r = await createRequest({ ...form, datasetId: form.datasetId ? +form.datasetId : null }); setForm(null); toast(`Logged ${r.ref}`); load(); onChange() } catch (e) { toast(errMsg(e), true) }
  }
  const update = async () => {
    try { await updateRequest(act.id, act.status, act.resolution); setAct(null); toast('Request updated'); load(); onChange() } catch (e) { toast(errMsg(e), true) }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5" style={{ borderBottom: `1px solid ${C.border}` }}>
        <span className="text-[12.5px]" style={{ color: C.textSecondary }}>Requests from people whose data you hold — access, correction, erasure or grievance. Due in {meta?.slaDays || 30} days.</span>
        <span className="ml-auto" />
        <Btn primary icon="ti-plus" onClick={() => setForm({ type: 'access', requester: '', contact: '', datasetId: '', details: '' })}>Log request</Btn>
      </div>
      <table className="w-full text-[12.5px]">
        <thead><tr style={{ color: C.textSecondary, background: C.surfaceAlt }}><Th>Ref</Th><Th>Requester</Th><Th>Type</Th><Th>Dataset</Th><Th>Status</Th><Th>Due</Th><Th right> </Th></tr></thead>
        <tbody>
          {(rows || []).map(r => (
            <tr key={r.id} style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary }}>
              <td className="px-4 py-2.5 mono font-semibold">{r.ref}</td>
              <td className="px-4 py-2.5">{r.requester}<div className="text-[11px]" style={{ color: C.textSecondary }}>{r.details}</div></td>
              <td className="px-4 py-2.5 capitalize">{r.type}</td>
              <td className="px-4 py-2.5" style={{ color: C.textSecondary }}>{r.dataset || '—'}</td>
              <td className="px-4 py-2.5"><Pill meta={REQ_STATUS[r.status] || REQ_STATUS.open}>{(REQ_STATUS[r.status] || REQ_STATUS.open).label}</Pill></td>
              <td className="px-4 py-2.5" style={{ color: r.overdue ? C.danger : C.textSecondary }}>{r.overdue ? 'Overdue · ' : ''}{fmtDate(r.dueAt)}</td>
              <td className="px-4 py-2.5 text-right">{['open', 'in_progress'].includes(r.status) && <Btn onClick={() => setAct({ ...r, status: r.status === 'open' ? 'in_progress' : 'completed' })}>Update</Btn>}</td>
            </tr>
          ))}
          {rows && !rows.length && <tr><td colSpan={7} className="px-4 py-7 text-center" style={{ color: C.textSecondary }}>No requests</td></tr>}
        </tbody>
      </table>
      {form && (
        <Modal title="Log data request" onClose={() => setForm(null)}
          footer={<><Btn onClick={() => setForm(null)}>Cancel</Btn><Btn primary disabled={!form.requester.trim()} onClick={create}>Log request</Btn></>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select className={inputCls} style={inputSt} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                {(meta?.requestTypes || []).map(t => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
              </select>
            </Field>
            <Field label="Dataset">
              <select className={inputCls} style={inputSt} value={form.datasetId} onChange={e => setForm({ ...form, datasetId: e.target.value })}>
                <option value="">Not sure</option>
                {datasets.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Requester name"><input className={inputCls} style={inputSt} value={form.requester} onChange={e => setForm({ ...form, requester: e.target.value })} /></Field>
            <Field label="Contact (phone / email)"><input className={inputCls} style={inputSt} value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></Field>
          </div>
          <Field label="Details"><textarea rows={3} className={inputCls} style={inputSt} value={form.details} onChange={e => setForm({ ...form, details: e.target.value })} /></Field>
        </Modal>
      )}
      {act && (
        <Modal title={`Update ${act.ref}`} onClose={() => setAct(null)}
          footer={<><Btn onClick={() => setAct(null)}>Cancel</Btn><Btn primary onClick={update}>Save</Btn></>}>
          <Field label="Status">
            <select className={inputCls} style={inputSt} value={act.status} onChange={e => setAct({ ...act, status: e.target.value })}>
              {(meta?.requestStatus || []).map(s => <option key={s} value={s}>{(REQ_STATUS[s] || {}).label || s}</option>)}
            </select>
          </Field>
          <Field label="Resolution note (required to close)"><textarea rows={3} className={inputCls} style={inputSt} value={act.resolution || ''} onChange={e => setAct({ ...act, resolution: e.target.value })} /></Field>
        </Modal>
      )}
    </Card>
  )
}

/* ───────────── Audit ───────────── */
function Audit({ toast }) {
  const [rows, setRows] = useState(null)
  useEffect(() => { getDataAudit().then(setRows).catch(e => toast(errMsg(e), true)) }, [toast])
  return (
    <Card className="overflow-hidden">
      <table className="w-full text-[12.5px]">
        <thead><tr style={{ color: C.textSecondary, background: C.surfaceAlt }}><Th>When</Th><Th>By</Th><Th>Action</Th><Th>Target</Th></tr></thead>
        <tbody>
          {(rows || []).map(a => (
            <tr key={a.id} style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary }}>
              <td className="px-4 py-2.5 whitespace-nowrap" style={{ color: C.textSecondary }}>{fmtDate(a.at)}</td>
              <td className="px-4 py-2.5">{a.by}</td><td className="px-4 py-2.5 font-medium">{a.action}</td>
              <td className="px-4 py-2.5" style={{ color: C.textSecondary }}>{a.target}</td>
            </tr>
          ))}
          {rows && !rows.length && <tr><td colSpan={4} className="px-4 py-7 text-center" style={{ color: C.textSecondary }}>No activity yet</td></tr>}
        </tbody>
      </table>
    </Card>
  )
}

export default function DataManagementView() {
  const navigate = useNavigate()
  const { tab: tp } = useParams()
  const tab = TABS.some(t => t[0] === tp) ? tp : 'overview'
  const [meta, setMeta] = useState(null)
  const [sum, setSum] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState(null)

  const toast = useCallback((text, bad) => { setMsg({ text, bad }); setTimeout(() => setMsg(null), 3500) }, [])
  const refresh = useCallback(() => getDataSummary().then(setSum).catch(e => setErr(errMsg(e))), [])
  useEffect(() => { getDataMeta().then(setMeta).catch(() => {}); refresh() }, [refresh])
  const go = (t) => navigate(t === 'overview' ? '/modules/data' : `/modules/data/${t}`)

  return (
    <div className="min-h-screen font-sans" style={{ background: C.bgApp }}>
      <Topbar C={C} />
      <div className="px-7 py-7 max-w-[1280px]">
        <button onClick={() => navigate('/home')} className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold mb-4 cursor-pointer bg-transparent border-none p-0" style={{ color: C.textSecondary }}>
          <i className="ti ti-arrow-left text-[14px]" aria-hidden="true"></i>Home
        </button>
        <h1 className="text-[22px] font-extrabold tracking-tight" style={{ color: C.textPrimary }}>Data Management</h1>
        <p className="text-[13px] mt-1 mb-5" style={{ color: C.textSecondary }}>Secure data collection, retention, backup &amp; governance</p>
        <div className="flex gap-2 flex-wrap mb-5">
          {TABS.map(([k, l, ic]) => (
            <button key={k} onClick={() => go(k)} className="text-[12.5px] px-3.5 py-2 rounded-full cursor-pointer font-semibold"
              style={{ border: `1px solid ${tab === k ? C.textPrimary : C.border}`, background: tab === k ? C.textPrimary : C.surface, color: tab === k ? '#fff' : C.textSecondary }}>
              <i className={`ti ${ic} mr-1`} aria-hidden="true"></i>{l}
            </button>
          ))}
        </div>
        {err ? (
          <Card className="p-6 text-[13px]" style={{ color: C.danger }}>{err}</Card>
        ) : tab === 'register' ? <Register meta={meta} toast={toast} />
          : tab === 'retention' ? <Retention toast={toast} onChange={refresh} />
            : tab === 'backups' ? <Backups meta={meta} toast={toast} onChange={refresh} />
              : tab === 'requests' ? <Requests meta={meta} toast={toast} onChange={refresh} />
                : tab === 'audit' ? <Audit toast={toast} />
                  : <Overview sum={sum} go={go} />}
      </div>
      {msg && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] text-[13px] font-semibold px-4 py-2.5 rounded-xl shadow-lg"
          style={{ background: msg.bad ? C.danger : C.textPrimary, color: '#fff' }}>{msg.text}</div>
      )}
    </div>
  )
}
