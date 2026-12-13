import { Link } from 'react-router-dom'

function NotFound() {
  return (
    <main className="not-found-page">
      <span className="page-kicker">404 · PAGE NOT FOUND</span>
      <h1>This page isn't in the flow.</h1>
      <p>The address may be incorrect, or the page may have moved.</p>
      <Link className="primary-link" to="/dashboard">
        Go to dashboard
      </Link>
    </main>
  )
}

export default NotFound
