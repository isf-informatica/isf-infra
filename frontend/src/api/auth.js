import api from './axios'

export const login = async (email, password) => {
  const params = new URLSearchParams()
  params.append('username', email)
  params.append('password', password)
  const res = await api.post('/easyreach/auth/login', params, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
  })
  return res.data
}

export const getMe = async () => {
  const res = await api.get('/easyreach/auth/me')
  return res.data
}
/* ── SSO / IAM integration (Dec 2026) — OpenID Connect: Entra ID, Google Workspace, Keycloak… ── */
// GET /easyreach/auth/sso/providers  (public, for login buttons)
export const getSsoProviders = async () => {
  const res = await api.get('/easyreach/auth/sso/providers')
  return res.data.data || []
}

// Full-page redirect target: backend sends the browser to the identity provider
export const ssoStartUrl = (key) =>
  `${api.defaults.baseURL}/easyreach/auth/sso/${encodeURIComponent(key)}/start?return_to=${encodeURIComponent(window.location.origin + '/sso-callback')}`

// Admin: provider config + recent SSO sign-ins
export const getSsoConfig = async () => (await api.get('/easyreach/auth/sso/config')).data
export const saveSsoProvider = async (p) => (await api.post('/easyreach/auth/sso/config', p)).data.data
export const testSsoProvider = async (key) => (await api.post(`/easyreach/auth/sso/config/${encodeURIComponent(key)}/test`)).data
export const deleteSsoProvider = async (key) => (await api.delete(`/easyreach/auth/sso/config/${encodeURIComponent(key)}`)).data
