import api from './axios'
import { getAllSchools, createSchool } from './schools'

export const getDevices = async (schoolId) => {
  const res = await api.get(`/easyreach/schools/${schoolId}/devices`)
  return res.data
}

/* ── Standalone single-PC support ──
   A loose PC (not part of a school/college/event) still needs an org container.
   We keep ONE shared "Standalone Devices" org and drop every quick-added PC into it. */
export const ensureStandaloneOrg = async () => {
  const list = await getAllSchools()
  const found = (list || []).find(
    s => s.institution_type === 'standalone' || s.name === 'Standalone Devices')
  if (found) return found.id
  const created = await createSchool({
    name: 'Standalone Devices', code: 'STANDALONE', institution_type: 'standalone',
  })
  return created.id   // { message, id, agent_token }
}

// Add one standalone PC → returns { schoolId, device:{ id, agent_token } }
export const quickAddPc = async (name) => {
  const schoolId = await ensureStandaloneOrg()
  const device = await addDevice(schoolId, { name: (name || 'PC').trim(), device_type: 'system' })
  return { schoolId, device }   // device = { message, id, agent_token }
}

// Live remote-screen viewer URL for a device (admin token comes from the app login)
export const remoteScreenUrl = (deviceId) =>
  `${window.location.origin}/mdm-screen.html?dev=${encodeURIComponent(deviceId)}`

export const addDevice = async (schoolId, data) => {
  const res = await api.post(`/easyreach/schools/${schoolId}/devices`, data)
  return res.data
}

export const deleteDevice = async (schoolId, deviceId) => {
  const res = await api.delete(`/easyreach/schools/${schoolId}/devices/${deviceId}`)
  return res.data
}

export const getCommandResult = async (commandId) => {
  const res = await api.get(`/easyreach/agent/command-result/${commandId}`)
  return res.data
}