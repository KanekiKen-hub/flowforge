import AppRoutes from './routes/AppRoutes.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import './App.css'

function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}

export default App
