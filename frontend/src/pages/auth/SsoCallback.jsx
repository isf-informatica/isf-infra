import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useAuthStore from '../../store/authStore'

/* SSO return page (Dec 2026) — backend redirects here with #token=…&name=…&role=…&email=…
   or #error=…  The fragment never reaches any server log. */
export default function SsoCallback() {
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()
  const [error] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('error') || '')

  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.slice(1))
    window.history.replaceState(null, '', '/sso-callback')       // token ko address bar se hatao
    const token = p.get('token')
    if (!token) return
    setAuth({ name: p.get('name'), role: p.get('role'), email: p.get('email') }, token)
    navigate(['requester', 'service_desk'].includes(p.get('role')) ? '/support' : '/home', { replace: true })
  }, [navigate, setAuth])

  return (
    <div className="min-h-screen flex items-center justify-center font-sans" style={{ background: '#111110' }}>
      <div className="w-full max-w-[400px] bg-white p-8 text-center">
        {error ? (
          <>
            <i className="ti ti-alert-circle text-[28px]" style={{ color: '#8A2A2A' }} aria-hidden="true"></i>
            <h2 className="text-lg font-extrabold uppercase tracking-tight mt-2" style={{ color: '#1A1A18' }}>Sign-in failed</h2>
            <p className="text-sm mt-2" style={{ color: '#5C5C57' }}>{error}</p>
            <button onClick={() => navigate('/login')} className="mt-6 w-full py-2.5 text-sm font-bold text-white border-none cursor-pointer" style={{ background: '#1A1A18' }}>
              Back to sign in
            </button>
          </>
        ) : (
          <p className="text-sm flex items-center justify-center gap-2" style={{ color: '#5C5C57' }}>
            <i className="ti ti-loader-2 animate-spin" aria-hidden="true"></i> Signing you in…
          </p>
        )}
      </div>
    </div>
  )
}
