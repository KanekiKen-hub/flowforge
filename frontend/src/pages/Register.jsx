import AuthPage from '../components/common/AuthPage.jsx'

function Register() {
  return (
    <AuthPage
      title="Create your account"
      description="Set up your FlowForge account to get started."
      alternateLabel="Already have an account?"
      alternateTo="/login"
      alternateText="Sign in"
    />
  )
}

export default Register
