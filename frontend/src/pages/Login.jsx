import AuthPage from '../components/common/AuthPage.jsx'

function Login() {
  return (
    <AuthPage
      title="Welcome back"
      description="Sign in to continue to your FlowForge workspace."
      alternateLabel="New to FlowForge?"
      alternateTo="/register"
      alternateText="Create an account"
    />
  )
}

export default Login
