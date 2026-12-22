import AuthForm from '../components/common/AuthForm.jsx'

function Register() {
  return (
    <AuthForm
      mode="register"
      title="Create your account"
      description="Set up your FlowForge account to get started."
      alternateLabel="Already have an account?"
      alternateTo="/login"
      alternateText="Sign in"
    />
  )
}

export default Register
