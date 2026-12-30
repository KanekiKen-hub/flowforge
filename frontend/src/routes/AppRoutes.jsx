import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import Workflows from '../pages/Workflows.jsx'
import CreateWorkflow from '../pages/CreateWorkflow.jsx'
import ExecutionHistory from '../pages/ExecutionHistory.jsx'
import ExecutionDetail from '../pages/ExecutionDetail.jsx'
import Settings from '../pages/Settings.jsx'
import Credentials from '../pages/Credentials.jsx'
import Login from '../pages/Login.jsx'
import Register from '../pages/Register.jsx'
import NotFound from '../pages/NotFound.jsx'
import ProtectedRoute from '../components/common/ProtectedRoute.jsx'

const WorkflowEditor = lazy(() => import('../pages/WorkflowEditor.jsx'))

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/workflows" element={<Workflows />} />
          <Route path="/workflows/new" element={<CreateWorkflow />} />
          <Route
            path="/workflows/:workflowId/editor"
            element={
              <Suspense
                fallback={
                  <p style={{ color: '#737d8e', fontSize: 13 }}>
                    Loading visual editor…
                  </p>
                }
              >
                <WorkflowEditor />
              </Suspense>
            }
          />
          <Route path="/executions" element={<ExecutionHistory />} />
          <Route path="/executions/:executionId" element={<ExecutionDetail />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/credentials" element={<Credentials />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export default AppRoutes
