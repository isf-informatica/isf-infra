import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Topbar from '../../components/common/Topbar'
import { getMdmDashboard, getMdmAlerts, getMdmDeviceList, getMdmDeviceDetails } from '../../api/mdmOps'
import { sendCommand } from '../../api/commands'

/* InfraDC Dashboard — poster wala view: Total / Compliant / Non-compliant / Online,
   device status donut, platform-wise, security posture, recent alerts,
   Devices list, Alerts & Logs, and a Device details panel.
   Same tokens as ReportsView / MdmHub so every page matches. */
const INK = '#1A1A18'
const SUB = '#5C5C57'

const C = {
  bgApp: '#E8E8E3',
  surface: '#FFFFFF',
  border: INK + '1F',
  borderStrong: INK + '3D',
  textPrimary: INK,
  textSecondary: SUB,
  textMuted: '#8A8A85',
  brandFrom: INK,
  brandTo: '#3A3A36',
  systemBg: '#F2F2EE',
  success: '#17B26A',
  successBg: '#ECFDF5',
  danger: '#B5322A',
  dangerBg: '#FBEAE9',
  warning: '#8A6816',
  warningBg: '#FBF3E0',
  info: '#2563EB',
  infoBg: '#EEF4FF',
}

const SEV = {
  high: { label: 'High', color: C.danger, bg: C.dangerBg, icon: 'ti-circle-x' },
  medium: { label: 'Medium', color: '#C2410C', bg: '#FFF1E8', icon: 'ti-alert-triangle' },
  low: { label: 'Low', color: C.warning, bg: C.warningBg, icon: 'ti-info-circle' },
}

const PLATFORM_ICON = { Android: 'ti-brand-android', Windows: 'ti-brand-windows', iOS: 'ti-brand-apple', Linux: 'ti-brand-ubuntu', macOS: 'ti-brand-apple', Other: 'ti-device-desktop' }
const KIND_LABEL = { compliance: 'Compliance', app: 'App block', geofence: 'Geofence', command: 'Command', battery: 'Battery', offline: 'Offline' }
const TABS = [
  { key: 'overview', label: 'Overview', icon: 'ti-layout-dashboard' },
  { key: 'devices', label: 'Devices', icon: 'ti-devices' },
  { key: 'alerts', label: 'Alerts & Logs', icon: 'ti-bell' },
]

const ago = (iso) => {
  if (!iso) return '—'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

function Card({ children, className = '', style = {} }) {
  return (
    <div className={`rounded-2xl ${className}`} style={{ background: C.surface, border: `1px solid ${C.border}`, ...style }}>
      {children}
    </div>
  )
}

function SevBadge({ s }) {
  const v = SEV[s] || SEV.low
  return (
    <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-semibold" style={{ background: v.bg, color: v.color }}>
      <i className={`ti ${v.icon} text-[12px]`} aria-hidden="true"></i>{v.label}
    </span>
  )
}

function Donut({ parts, total }) {
  const R = 52, L = 2 * Math.PI * R
  let off = 0
  return (
    <svg viewBox="0 0 140 140" className="w-[150px] h-[150px] shrink-0">
      <circle cx="70" cy="70" r={R} fill="none" stroke={C.systemBg} strokeWidth="16" />
      {total > 0 && parts.filter(p => p.value > 0).map(p => {
        const len = (p.value / total) * L
        const el = (
          <circle key={p.label} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth="16"
            strokeDasharray={`${len} ${L - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />
        )
        off += len
        return el
      })}
      <text x="70" y="68" textAnchor="middle" fontSize="22" fontWeight="700" fill={C.textPrimary}>{total.toLocaleString('en-IN')}</text>
      <text x="70" y="86" textAnchor="middle" fontSize="11" fill={C.textSecondary}>Total</text>
    </svg>
  )
}

function Overview({ dash, onOpenDevice, onAllAlerts }) {
  const t = dash?.totals || {}
  const sec = dash?.security || {}
  const kpis = [
    { label: 'Total devices', value: t.devices ?? 0, note: `${t.institutions ?? 0} institutions`, color: C.brandFrom, icon: 'ti-devices' },
    { label: 'Compliant devices', value: t.compliant ?? 0, note: `${t.compliantPct ?? 0}%`, color: C.success, icon: 'ti-shield-check' },
    { label: 'Non-compliant', value: t.nonCompliant ?? 0, note: `${t.nonCompliantPct ?? 0}%`, color: C.danger, icon: 'ti-shield-x' },
    { label: 'Online devices', value: t.online ?? 0, note: `${t.onlinePct ?? 0}%`, color: C.info, icon: 'ti-wifi' },
  ]
  const parts = [
    { label: 'Online', value: t.online ?? 0, pct: t.onlinePct ?? 0, color: C.success },
    { label: 'Offline', value: t.offline ?? 0, pct: t.offlinePct ?? 0, color: C.info },
    { label: 'Maintenance', value: t.maintenance ?? 0, pct: t.maintenancePct ?? 0, color: C.danger },
  ]
  const plats = dash?.platforms || []
  const maxPlat = Math.max(1, ...plats.map(p => p.count))
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(k => (
          <Card key={k.label} className="p-5" style={{ borderTop: `3px solid ${k.color}` }}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-[12px] font-medium" style={{ color: C.textSecondary }}>{k.label}</span>
              <i className={`ti ${k.icon} text-[17px]`} style={{ color: k.color }} aria-hidden="true"></i>
            </div>
            <div className="text-[30px] font-semibold leading-none tabular-nums" style={{ color: C.textPrimary }}>{Number(k.value).toLocaleString('en-IN')}</div>
            <div className="text-[12px] mt-2 font-semibold" style={{ color: k.color }}>{k.note}</div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        <Card className="p-5">
          <div className="text-[13px] font-bold mb-3" style={{ color: C.textPrimary }}>Device status</div>
          <div className="flex items-center gap-5">
            <Donut parts={parts} total={t.devices ?? 0} />
            <div className="space-y-2.5">
              {parts.map(p => (
                <div key={p.label} className="text-[12px]">
                  <div className="flex items-center gap-2 font-semibold" style={{ color: C.textPrimary }}>
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: p.color }} />{p.label}
                  </div>
                  <div className="pl-[18px] tabular-nums" style={{ color: C.textSecondary }}>{p.value.toLocaleString('en-IN')} ({p.pct}%)</div>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="text-[13px] font-bold mb-4" style={{ color: C.textPrimary }}>Platform wise</div>
          <div className="space-y-3">
            {plats.map(p => (
              <div key={p.name} className="flex items-center gap-3 text-[12px]">
                <div className="w-[78px] flex items-center gap-1.5 shrink-0" style={{ color: C.textPrimary }}>
                  <i className={`ti ${PLATFORM_ICON[p.name] || 'ti-device-desktop'} text-[14px]`} aria-hidden="true"></i>{p.name}
                </div>
                <div className="flex-1 h-3 rounded-full" style={{ background: C.systemBg }}>
                  <div className="h-3 rounded-full" style={{ width: `${(p.count / maxPlat) * 100}%`, background: C.info, minWidth: p.count ? 6 : 0 }} />
                </div>
                <div className="w-12 text-right tabular-nums font-semibold" style={{ color: C.textPrimary }}>{p.count.toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] mt-4" style={{ color: C.textMuted }}>Android / iOS / Linux counts fill in as those agents enroll.</p>
        </Card>

        <Card className="p-5">
          <div className="text-[13px] font-bold mb-4" style={{ color: C.textPrimary }}>Security posture</div>
          {[
            { label: 'Disk encryption on', a: sec.encrypted ?? 0, b: sec.encryptionKnown ?? 0, icon: 'ti-lock' },
            { label: 'Antivirus + real-time on', a: sec.antivirusOn ?? 0, b: sec.antivirusKnown ?? 0, icon: 'ti-shield-lock' },
          ].map(r => (
            <div key={r.label} className="mb-3.5">
              <div className="flex items-center justify-between text-[12px] mb-1.5" style={{ color: C.textPrimary }}>
                <span className="flex items-center gap-1.5"><i className={`ti ${r.icon}`} aria-hidden="true"></i>{r.label}</span>
                <span className="tabular-nums font-semibold">{r.a}/{r.b} · {pct(r.a, r.b)}%</span>
              </div>
              <div className="h-2 rounded-full" style={{ background: C.systemBg }}>
                <div className="h-2 rounded-full" style={{ width: `${pct(r.a, r.b)}%`, background: pct(r.a, r.b) >= 90 ? C.success : C.warning }} />
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between text-[12px] pt-1" style={{ color: C.textPrimary }}>
            <span className="flex items-center gap-1.5"><i className="ti ti-battery-1" aria-hidden="true"></i>Low battery (&lt;15%)</span>
            <span className="tabular-nums font-semibold" style={{ color: sec.lowBattery ? C.danger : C.textPrimary }}>{sec.lowBattery ?? 0}</span>
          </div>
          <div className="flex items-center justify-between text-[12px] pt-2.5" style={{ color: C.textSecondary }}>
            <span>Devices reporting health</span><span className="tabular-nums">{sec.reporting ?? 0}</span>
          </div>
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: `1px solid ${C.border}` }}>
          <div className="text-[13px] font-bold" style={{ color: C.textPrimary }}>Recent alerts</div>
          <div className="flex items-center gap-2">
            {Object.entries(dash?.alertCounts || {}).map(([k, n]) => (
              <span key={k} className="text-[11px] px-2 py-0.5 rounded-full font-semibold" style={{ background: SEV[k]?.bg, color: SEV[k]?.color }}>{n} {k}</span>
            ))}
            <button onClick={onAllAlerts} className="text-[12px] font-semibold ml-2 cursor-pointer bg-transparent border-none" style={{ color: C.info }}>View all</button>
          </div>
        </div>
        <AlertTable rows={dash?.recentAlerts || []} onOpenDevice={onOpenDevice} empty="No alerts in the last 7 days" />
      </Card>
    </>
  )
}

function AlertTable({ rows, onOpenDevice, empty }) {
  return (
    <table className="w-full text-[12.5px]">
      <thead>
        <tr style={{ color: C.textSecondary, background: C.systemBg }}>
          <th className="text-left font-medium px-5 py-2.5">Device</th>
          <th className="text-left font-medium px-3 py-2.5">Issue</th>
          <th className="text-left font-medium px-3 py-2.5">Type</th>
          <th className="text-left font-medium px-3 py-2.5">Severity</th>
          <th className="text-right font-medium px-5 py-2.5">Time</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(a => (
          <tr key={a.id} style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary }}>
            <td className="px-5 py-2.5">
              <button className="font-semibold cursor-pointer bg-transparent border-none p-0 text-left" style={{ color: C.textPrimary }}
                onClick={() => onOpenDevice?.(a.device)}>{a.device}</button>
              <div className="text-[11px]" style={{ color: C.textSecondary }}>{a.school}</div>
            </td>
            <td className="px-3 py-2.5">{a.issue}{a.policy ? <span style={{ color: C.textSecondary }}> · {a.policy}</span> : null}</td>
            <td className="px-3 py-2.5" style={{ color: C.textSecondary }}>{KIND_LABEL[a.kind] || a.kind}</td>
            <td className="px-3 py-2.5"><SevBadge s={a.severity} /></td>
            <td className="px-5 py-2.5 text-right tabular-nums" style={{ color: C.textSecondary }}>{ago(a.at)}</td>
          </tr>
        ))}
        {!rows.length && (
          <tr><td colSpan={5} className="px-5 py-7 text-center" style={{ color: C.textSecondary }}>{empty}</td></tr>
        )}
      </tbody>
    </table>
  )
}

function DevicesTab({ devices, onOpen }) {
  const [q, setQ] = useState('')
  const [f, setF] = useState('all')
  const rows = devices.filter(d =>
    (!q || `${d.name} ${d.school} ${d.user || ''} ${d.os}`.toLowerCase().includes(q.toLowerCase())) &&
    (f === 'all' || (f === 'online' && d.online) || (f === 'offline' && !d.online) || (f === 'noncompliant' && !d.compliant)))
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-3.5 flex-wrap" style={{ borderBottom: `1px solid ${C.border}` }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search device, institution, user…"
          className="text-[12.5px] px-3 py-2 rounded-lg outline-none w-72" style={{ border: `1px solid ${C.border}`, background: C.systemBg }} />
        {['all', 'online', 'offline', 'noncompliant'].map(k => (
          <button key={k} onClick={() => setF(k)} className="text-[12px] px-3 py-1.5 rounded-full cursor-pointer font-semibold"
            style={{ border: `1px solid ${f === k ? C.textPrimary : C.border}`, background: f === k ? C.textPrimary : C.surface, color: f === k ? '#fff' : C.textSecondary }}>
            {k === 'noncompliant' ? 'Non-compliant' : k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
        <span className="ml-auto text-[12px]" style={{ color: C.textSecondary }}>{rows.length} of {devices.length}</span>
      </div>
      <table className="w-full text-[12.5px]">
        <thead>
          <tr style={{ color: C.textSecondary, background: C.systemBg }}>
            <th className="text-left font-medium px-5 py-2.5">Device</th>
            <th className="text-left font-medium px-3 py-2.5">Institution</th>
            <th className="text-left font-medium px-3 py-2.5">Platform</th>
            <th className="text-left font-medium px-3 py-2.5">Status</th>
            <th className="text-left font-medium px-3 py-2.5">Compliance</th>
            <th className="text-right font-medium px-3 py-2.5">Battery</th>
            <th className="text-right font-medium px-5 py-2.5">Last seen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(d => (
            <tr key={d.id} className="cursor-pointer" onClick={() => onOpen(d.id)} style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary }}
              onMouseEnter={e => { e.currentTarget.style.background = C.systemBg }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
              <td className="px-5 py-2.5 font-semibold">{d.name}<div className="text-[11px] font-normal" style={{ color: C.textSecondary }}>{d.user || d.os || ''}</div></td>
              <td className="px-3 py-2.5">{d.school}</td>
              <td className="px-3 py-2.5"><i className={`ti ${PLATFORM_ICON[d.platform] || 'ti-device-desktop'} mr-1`} aria-hidden="true"></i>{d.platform}</td>
              <td className="px-3 py-2.5" style={{ color: d.online ? C.success : C.textSecondary }}>{d.online ? 'Online' : 'Offline'}</td>
              <td className="px-3 py-2.5" style={{ color: d.compliant ? C.success : C.danger }}>{d.compliant ? 'Compliant' : 'Non-compliant'}</td>
              <td className="px-3 py-2.5 text-right tabular-nums" style={{ color: d.battery != null && d.battery < 15 ? C.danger : C.textPrimary }}>{d.battery != null ? `${d.battery}%` : '—'}</td>
              <td className="px-5 py-2.5 text-right" style={{ color: C.textSecondary }}>{ago(d.lastSeen)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={7} className="px-5 py-7 text-center" style={{ color: C.textSecondary }}>No devices</td></tr>}
        </tbody>
      </table>
    </Card>
  )
}

function AlertsTab({ onOpenDevice }) {
  const [sev, setSev] = useState('')
  const [kind, setKind] = useState('')
  const [days, setDays] = useState(7)
  const [q, setQ] = useState('')
  const [res, setRes] = useState({ data: [], kinds: [], total: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      setLoading(true)
      getMdmAlerts({ severity: sev || undefined, kind: kind || undefined, q: q || undefined, days })
        .then(r => { if (live) setRes(r) })
        .catch(err => console.error(err))
        .finally(() => { if (live) setLoading(false) })
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [sev, kind, days, q])

  const exportCsv = () => {
    const head = ['Time', 'Device', 'Institution', 'Issue', 'Type', 'Severity']
    const lines = [head, ...res.data.map(a => [a.at, a.device, a.school, a.issue, KIND_LABEL[a.kind] || a.kind, a.severity])]
    const csv = lines.map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
    const el = document.createElement('a'); el.href = url; el.download = `infradc-alerts-${days}d.csv`; el.click()
    URL.revokeObjectURL(url)
  }

  const sel = 'text-[12.5px] px-3 py-2 rounded-lg outline-none cursor-pointer'
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-3.5 flex-wrap" style={{ borderBottom: `1px solid ${C.border}` }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search device, issue…"
          className="text-[12.5px] px-3 py-2 rounded-lg outline-none w-60" style={{ border: `1px solid ${C.border}`, background: C.systemBg }} />
        <select value={sev} onChange={e => setSev(e.target.value)} className={sel} style={{ border: `1px solid ${C.border}`, background: C.surface }}>
          <option value="">All severities</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
        </select>
        <select value={kind} onChange={e => setKind(e.target.value)} className={sel} style={{ border: `1px solid ${C.border}`, background: C.surface }}>
          <option value="">All types</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={days} onChange={e => setDays(Number(e.target.value))} className={sel} style={{ border: `1px solid ${C.border}`, background: C.surface }}>
          {[1, 7, 30, 90].map(d => <option key={d} value={d}>Last {d} day{d > 1 ? 's' : ''}</option>)}
        </select>
        <span className="ml-auto text-[12px]" style={{ color: C.textSecondary }}>{loading ? 'Loading…' : `${res.total} alerts`}</span>
        <button onClick={exportCsv} disabled={!res.data.length} className="text-[12px] px-3 py-1.5 rounded-full cursor-pointer font-semibold"
          style={{ border: `1px solid ${C.border}`, background: C.surface, color: C.textPrimary, opacity: res.data.length ? 1 : 0.5 }}>
          <i className="ti ti-download mr-1" aria-hidden="true"></i>Export CSV
        </button>
      </div>
      <AlertTable rows={res.data} onOpenDevice={onOpenDevice} empty="No alerts match these filters" />
    </Card>
  )
}

function DevicePanel({ id, onClose }) {
  const [d, setD] = useState(null)
  const [msg, setMsg] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    let live = true
    getMdmDeviceDetails(id).then(r => { if (live) setD(r) }).catch(() => { if (live) setMsg('Could not load device') })
    return () => { live = false }
  }, [id])

  const runCheck = async () => {
    setMsg('Health check sent — results arrive when the agent next checks in.')
    try { await sendCommand(d.schoolId, 'HEALTH_CHECK', {}, d.id) } catch { setMsg('Could not send health check') }
  }

  const h = d?.health || {}
  const yes = (v, ok = 'On', bad = 'Off') => v == null ? <span style={{ color: C.textMuted }}>Unknown</span> : <span style={{ color: v ? C.success : C.danger }}>{v ? ok : bad}</span>
  const rows = d ? [
    ['Compliance', <span key="c" style={{ color: d.compliant ? C.success : C.danger }}>{d.compliant ? 'Compliant' : 'Non-compliant'}</span>],
    ['Battery', h.battery != null ? <span key="b" style={{ color: h.battery < 15 ? C.danger : C.textPrimary }}>{h.battery}%</span> : '—'],
    ['Last seen', ago(d.lastSeen)],
    ['User', h.user || '—'],
    ['Location', d.location || d.school || '—'],
    ['OS version', h.osVersion || d.os || '—'],
    ['Antivirus', yes(h.antivirus == null ? null : (h.antivirus && h.realtime !== false))],
    ['Firewall', yes(h.firewall)],
    ['Disk encryption', yes(h.diskEncrypted)],
    ['Last OS patch', h.lastPatchDays != null ? `${h.lastPatchDays} days ago` : '—'],
    ['IP address', d.ip || '—'],
    ['Groups', d.groups?.length ? d.groups.join(', ') : '—'],
  ] : []

  return (
    <div className="fixed inset-0 z-50 flex justify-end" style={{ background: 'rgba(26,26,24,0.35)' }} onClick={onClose}>
      <div className="h-full w-full max-w-[420px] overflow-y-auto p-6" style={{ background: C.bgApp }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div className="text-[13px] font-bold" style={{ color: C.textPrimary }}>Device details</div>
          <button onClick={onClose} className="w-8 h-8 rounded-full cursor-pointer" style={{ border: `1px solid ${C.border}`, background: C.surface }} aria-label="Close">
            <i className="ti ti-x" aria-hidden="true"></i>
          </button>
        </div>
        {!d ? (
          <div className="text-[12.5px]" style={{ color: C.textSecondary }}>{msg || 'Loading…'}</div>
        ) : (
          <>
            <Card className="p-5">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: C.systemBg }}>
                  <i className={`ti ${PLATFORM_ICON[d.platform] || 'ti-device-desktop'} text-[22px]`} aria-hidden="true"></i>
                </div>
                <div>
                  <div className="text-[15px] font-bold" style={{ color: C.textPrimary }}>{d.name}</div>
                  <div className="text-[12px]" style={{ color: C.textSecondary }}>{d.platform} · {d.school}</div>
                  <div className="text-[12px] font-semibold" style={{ color: d.online ? C.success : C.textSecondary }}>{d.online ? 'Online' : 'Offline'}</div>
                </div>
              </div>
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between text-[12.5px] py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                  <span style={{ color: C.textSecondary }}>{k}</span><span className="text-right font-medium" style={{ color: C.textPrimary }}>{v}</span>
                </div>
              ))}
              {!d.health && <p className="text-[11.5px] mt-2" style={{ color: C.textMuted }}>No health report yet — install the latest agent ZIP on this PC.</p>}
            </Card>

            <div className="flex gap-2 mt-3">
              <button onClick={runCheck} className="flex-1 text-[12.5px] font-semibold py-2.5 rounded-xl cursor-pointer text-white" style={{ background: C.textPrimary, border: 'none' }}>
                <i className="ti ti-heartbeat mr-1" aria-hidden="true"></i>Run health check
              </button>
              <button onClick={() => navigate('/mdm/remote-management')} className="flex-1 text-[12.5px] font-semibold py-2.5 rounded-xl cursor-pointer"
                style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.textPrimary }}>
                <i className="ti ti-device-remote mr-1" aria-hidden="true"></i>Remote support
              </button>
            </div>
            {msg && <p className="text-[11.5px] mt-2" style={{ color: C.textSecondary }}>{msg}</p>}

            <div className="text-[12px] font-bold mt-5 mb-2" style={{ color: C.textPrimary }}>Open issues ({d.violations.length})</div>
            {d.violations.map(v => (
              <div key={v.id} className="flex items-center justify-between text-[12px] py-2 px-3 mb-1.5 rounded-lg" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                <span style={{ color: C.textPrimary }}>{v.reason}<span style={{ color: C.textSecondary }}> · {v.policy}</span></span><SevBadge s={v.severity} />
              </div>
            ))}
            {!d.violations.length && <div className="text-[12px]" style={{ color: C.textSecondary }}>None</div>}

            <div className="text-[12px] font-bold mt-5 mb-2" style={{ color: C.textPrimary }}>Recent commands</div>
            {d.commands.map(c => (
              <div key={c.id} className="flex justify-between text-[12px] py-1.5" style={{ borderTop: `1px solid ${C.border}`, color: C.textPrimary }}>
                <span>{c.type.replace(/_/g, ' ')}</span>
                <span style={{ color: c.status === 'failed' ? C.danger : c.status === 'done' ? C.success : C.textSecondary }}>{c.status} · {ago(c.at)}</span>
              </div>
            ))}
            {!d.commands.length && <div className="text-[12px]" style={{ color: C.textSecondary }}>None</div>}
          </>
        )}
      </div>
    </div>
  )
}

export default function DashboardView() {
  const navigate = useNavigate()
  const { tab: tabParam } = useParams()
  const tab = TABS.some(t => t.key === tabParam) ? tabParam : 'overview'
  const [dash, setDash] = useState(null)
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState(null)

  const load = useCallback(() => {
    Promise.all([getMdmDashboard(), getMdmDeviceList()])
      .then(([d, list]) => { setDash(d); setDevices(list) })
      .catch(err => console.error(err))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 30000)        // auto-refresh every 30 s
    return () => clearInterval(t)
  }, [load])

  const byName = useMemo(() => Object.fromEntries(devices.map(d => [d.name, d.id])), [devices])
  const openByName = (name) => { if (byName[name]) setOpenId(byName[name]) }

  return (
    <div className="min-h-screen font-sans" style={{ background: C.bgApp }}>
      <Topbar C={C} />
      <div className="px-7 py-7 max-w-[1280px]">
        <button onClick={() => navigate('/mdm')}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold mb-4 cursor-pointer bg-transparent border-none p-0" style={{ color: C.textSecondary }}>
          <i className="ti ti-arrow-left text-[14px]" aria-hidden="true"></i>Back to MDM
        </button>
        <div className="flex items-end justify-between flex-wrap gap-3 mb-5">
          <div>
            <h1 className="text-[22px] font-extrabold tracking-tight" style={{ color: C.textPrimary }}>InfraDC dashboard</h1>
            <p className="text-[13px] mt-1" style={{ color: C.textSecondary }}>
              Live device health, compliance and alerts · auto-refreshes every 30 s
              {dash?.generatedAt ? ` · updated ${new Date(dash.generatedAt).toLocaleTimeString('en-IN')}` : ''}
            </p>
          </div>
          <div className="flex gap-2">
            {TABS.map(t => (
              <button key={t.key} onClick={() => navigate(t.key === 'overview' ? '/mdm/dashboard' : `/mdm/dashboard/${t.key}`)}
                className="text-[12.5px] px-3.5 py-2 rounded-full cursor-pointer font-semibold"
                style={{ border: `1px solid ${tab === t.key ? C.textPrimary : C.border}`, background: tab === t.key ? C.textPrimary : C.surface, color: tab === t.key ? '#fff' : C.textSecondary }}>
                <i className={`ti ${t.icon} mr-1`} aria-hidden="true"></i>{t.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-10" style={{ color: C.textSecondary }}>
            <i className="ti ti-loader-2 animate-spin" aria-hidden="true"></i> Loading…
          </div>
        ) : tab === 'devices' ? (
          <DevicesTab devices={devices} onOpen={setOpenId} />
        ) : tab === 'alerts' ? (
          <AlertsTab onOpenDevice={openByName} />
        ) : (
          <Overview dash={dash} onOpenDevice={openByName} onAllAlerts={() => navigate('/mdm/dashboard/alerts')} />
        )}
      </div>
      {openId && <DevicePanel id={openId} onClose={() => setOpenId(null)} />}
    </div>
  )
}
