import { useEffect, useState } from 'react'
import { apiRequest } from '../api/client.js'
import './credentials.css'

function Credentials() {
  const [credentials, setCredentials] = useState([])
  const [providers, setProviders] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [name, setName] = useState('')
  const [provider, setProvider] = useState('custom-api')
  const [secret, setSecret] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setLoadError('')
      try {
        const [credentialPayload, providerPayload] = await Promise.all([
          apiRequest('/credentials'),
          apiRequest('/credentials/providers'),
        ])
        if (!active) return
        setCredentials(credentialPayload.data.credentials)
        setProviders(providerPayload.data.providers)
      } catch (loadFailure) {
        if (active) setLoadError(loadFailure.message || 'Unable to load credentials.')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  function resetForm() {
    setEditingId(null)
    setName('')
    setProvider(providers[0]?.id || 'custom-api')
    setSecret('')
  }

  function editCredential(credential) {
    setEditingId(credential.id)
    setName(credential.name)
    setProvider(credential.provider)
    setSecret('')
    setMessage('')
    setError('')
  }

  async function saveCredential(event) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    setError('')
    const body = { name, provider }
    if (secret) body.secret = secret
    try {
      const payload = await apiRequest(
        editingId ? `/credentials/${encodeURIComponent(editingId)}` : '/credentials',
        {
          method: editingId ? 'PUT' : 'POST',
          body: JSON.stringify(body),
        },
      )
      const saved = payload.data.credential
      setCredentials((current) => editingId
        ? current.map((item) => item.id === saved.id ? saved : item)
        : [saved, ...current])
      setMessage(editingId ? 'Credential updated.' : 'Credential saved.')
      resetForm()
    } catch (saveFailure) {
      setError(saveFailure.message || 'Unable to save credential.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteCredential(credential) {
    if (!window.confirm(`Delete "${credential.name}"? Workflows using it will no longer authenticate.`)) {
      return
    }
    setError('')
    setMessage('')
    try {
      await apiRequest(`/credentials/${encodeURIComponent(credential.id)}`, {
        method: 'DELETE',
      })
      setCredentials((current) => current.filter((item) => item.id !== credential.id))
      if (editingId === credential.id) resetForm()
      setMessage('Credential deleted.')
    } catch (deleteFailure) {
      setError(deleteFailure.message || 'Unable to delete credential.')
    }
  }

  const providerName = (id) =>
    providers.find((item) => item.id === id)?.displayName || id

  return (
    <main className="credentials-page">
      <header className="credentials-heading">
        <div>
          <span className="page-kicker">Security</span>
          <h1>Credentials</h1>
          <p>Store secrets securely and reference them from HTTP Request steps.</p>
        </div>
      </header>

      {(message || error || loadError) && (
        <p className={error || loadError ? 'credentials-feedback credentials-error' : 'credentials-feedback'}
          role={error || loadError ? 'alert' : 'status'}>
          {error || loadError || message}
        </p>
      )}

      <div className="credentials-grid">
        <section className="credentials-card" aria-labelledby="credential-form-title">
          <h2 id="credential-form-title">
            {editingId ? 'Edit credential' : 'Add a credential'}
          </h2>
          <p className="credentials-muted">
            Existing secret values are never displayed. Enter a new value only to create or rotate a secret.
          </p>
          <form onSubmit={saveCredential}>
            <label className="credentials-field">
              <span>Name</span>
              <input
                autoComplete="off"
                maxLength={191}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
            <label className="credentials-field">
              <span>Provider</span>
              <select
                onChange={(event) => setProvider(event.target.value)}
                required
                value={provider}
              >
                {providers.map((item) => (
                  <option key={item.id} value={item.id}>{item.displayName}</option>
                ))}
              </select>
            </label>
            <label className="credentials-field">
              <span>{editingId ? 'New secret (optional)' : 'Secret'}</span>
              <input
                autoComplete="new-password"
                onChange={(event) => setSecret(event.target.value)}
                required={!editingId}
                type="password"
                value={secret}
              />
            </label>
            <div className="credentials-actions">
              <button disabled={saving || loading} type="submit">
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save credential'}
              </button>
              {editingId && (
                <button onClick={resetForm} type="button">Cancel</button>
              )}
            </div>
          </form>
        </section>

        <section className="credentials-card" aria-labelledby="saved-credentials-title">
          <h2 id="saved-credentials-title">Saved credentials</h2>
          {loading && <p className="credentials-muted">Loading credentials…</p>}
          {!loading && credentials.length === 0 && (
            <p className="credentials-muted">No credentials saved yet.</p>
          )}
          <div className="credentials-list">
            {credentials.map((credential) => (
              <article className="credential-item" key={credential.id}>
                <div>
                  <h3>{credential.name}</h3>
                  <p>{providerName(credential.provider)}</p>
                  <small>Updated {new Date(credential.updatedAt).toLocaleString()}</small>
                </div>
                <div className="credentials-actions">
                  <button onClick={() => editCredential(credential)} type="button">Edit</button>
                  <button
                    className="credentials-delete"
                    onClick={() => deleteCredential(credential)}
                    type="button"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}

export default Credentials
