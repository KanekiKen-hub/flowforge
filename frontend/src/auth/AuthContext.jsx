import { useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../api/client.js'
import { AuthContext } from './authContext.js'
import {
  clearStoredToken,
  getStoredToken,
  storeToken,
} from './tokenStorage.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    async function restoreSession() {
      const token = getStoredToken()
      if (!token) {
        if (active) setLoading(false)
        return
      }

      try {
        const payload = await apiRequest('/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (active) setUser(payload.data.user)
      } catch (error) {
        if (error.status === 401) clearStoredToken()
        if (active) setUser(null)
      } finally {
        if (active) setLoading(false)
      }
    }

    restoreSession()
    return () => {
      active = false
    }
  }, [])

  async function login({ email, password }) {
    const payload = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    storeToken(payload.data.token)
    setUser(payload.data.user)
    return payload.data.user
  }

  async function register({ name, email, password }) {
    const payload = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    })
    storeToken(payload.data.token)
    setUser(payload.data.user)
    return payload.data.user
  }

  function logout() {
    clearStoredToken()
    setUser(null)
  }

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      loading,
      login,
      register,
      logout,
    }),
    [user, loading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

