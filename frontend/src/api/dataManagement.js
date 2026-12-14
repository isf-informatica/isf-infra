import api from './axios'

/* ─────────────────────────────────────────────────────────────────────────────
   Data Management API — LIVE backend (Dec 2026).
   Data register, retention (preview → purge), backups, DPDP data-principal
   requests and audit.  Endpoints: /easyreach/data/...  (admin / developer only)
   ───────────────────────────────────────────────────────────────────────────── */
const B = '/easyreach/data'

export const getDataMeta = async () => (await api.get(`${B}/meta`)).data
export const getDataSummary = async () => (await api.get(`${B}/summary`)).data

/* ── Data register ── */
export const getDatasets = async () => (await api.get(`${B}/datasets`)).data.data || []
export const saveDataset = async (ds) => {
  const res = ds.id ? await api.put(`${B}/datasets/${ds.id}`, ds) : await api.post(`${B}/datasets`, ds)
  return res.data.data
}
export const removeDataset = async (id) => (await api.delete(`${B}/datasets/${id}`)).data

/* ── Retention ── */
export const getRetention = async () => (await api.get(`${B}/retention`)).data.data || []
export const setRetention = async (key, days, enabled) => (await api.put(`${B}/retention/${key}`, { days, enabled })).data.data
export const previewRetention = async (key) => (await api.post(`${B}/retention/${key}/preview`)).data
export const purgeRetention = async (key) => (await api.post(`${B}/retention/${key}/purge`, { confirm: true })).data
export const runAllRetention = async () => (await api.post(`${B}/retention/run-all`)).data

/* ── Backups ── */
export const getBackups = async () => (await api.get(`${B}/backups`)).data.data || []
export const createBackup = async (groups, note) => (await api.post(`${B}/backups`, { groups, note })).data.data
export const downloadBackup = async (b) => {
  const res = await api.get(`${B}/backups/${b.id}/download`, { responseType: 'blob' })
  if (res.data.type === 'application/json') {           // S3 presigned URL
    const j = JSON.parse(await res.data.text())
    if (j.url) window.open(j.url, '_blank', 'noopener')
    return
  }
  const url = URL.createObjectURL(res.data)
  const el = document.createElement('a'); el.href = url; el.download = b.file; el.click()
  URL.revokeObjectURL(url)
}

/* ── Data-principal requests (DPDP Act 2023) ── */
export const getRequests = async () => (await api.get(`${B}/requests`)).data.data || []
export const createRequest = async (r) => (await api.post(`${B}/requests`, r)).data.data
export const updateRequest = async (id, status, resolution) => (await api.patch(`${B}/requests/${id}`, { status, resolution })).data.data

/* ── Audit ── */
export const getDataAudit = async () => (await api.get(`${B}/audit`)).data.data || []
