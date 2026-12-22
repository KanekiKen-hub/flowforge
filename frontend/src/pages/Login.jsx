import AuthForm from '../components/common/AuthForm.jsx'

function Login() {
  return (
    <AuthForm
      mode="login"
      title="Welcome back"
      description="Sign in to continue to your FlowForge workspace."
      alternateLabel="New to FlowForge?"
      alternateTo="/register"
      alternateText="Create an account"
    />
  )
}

export default Login
