import { Link } from 'react-router-dom'

function AuthPage({ title, description, alternateLabel, alternateTo, alternateText }) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="brand auth-brand" to="/dashboard">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span>FlowForge</span>
        </Link>
        <span className="page-kicker">GET STARTED</span>
        <h1>{title}</h1>
        <p>{description}</p>
        <div className="auth-placeholder">Account access will be available in a future step.</div>
        <div className="auth-alternate">
          {alternateLabel}{' '}
          <Link to={alternateTo}>{alternateText}</Link>
        </div>
      </section>
    </main>
  )
}

export default AuthPage
