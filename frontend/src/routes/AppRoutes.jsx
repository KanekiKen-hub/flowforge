import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import Workflows from '../pages/Workflows.jsx'
import CreateWorkflow from '../pages/CreateWorkflow.jsx'
import ExecutionHistory from '../pages/ExecutionHistory.jsx'
import Settings from '../pages/Settings.jsx'
import Login from '../pages/Login.jsx'
import Register from '../pages/Register.jsx'
import NotFound from '../pages/NotFound.jsx'

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/workflows" element={<Workflows />} />
        <Route path="/workflows/new" element={<CreateWorkflow />} />
        <Route path="/executions" element={<ExecutionHistory />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export default AppRoutes
