export const dashboardStats = [
  {
    label: 'Total Workflows',
    value: '12',
    supportingText: 'Across this workspace',
    icon: 'workflow',
    tone: 'violet',
  },
  {
    label: 'Active Workflows',
    value: '8',
    supportingText: 'Ready to run',
    icon: 'active',
    tone: 'green',
  },
  {
    label: 'Total Executions',
    value: '1,284',
    supportingText: 'In the last 30 days',
    icon: 'executions',
    tone: 'blue',
  },
  {
    label: 'Failed Executions',
    value: '7',
    supportingText: '0.5% of recent runs',
    icon: 'failed',
    tone: 'orange',
  },
]

export const recentWorkflows = [
  {
    id: 'customer-onboarding',
    name: 'New customer onboarding',
    trigger: 'New sign-up',
    lastRun: '2 min ago',
    status: 'active',
  },
  {
    id: 'support-triage',
    name: 'Support ticket triage',
    trigger: 'New support ticket',
    lastRun: '14 min ago',
    status: 'active',
  },
  {
    id: 'weekly-sales-report',
    name: 'Weekly sales report',
    trigger: 'Every Monday, 9 AM',
    lastRun: 'Yesterday',
    status: 'paused',
  },
  {
    id: 'lead-sync',
    name: 'Sync new leads to CRM',
    trigger: 'New form response',
    lastRun: '3 hours ago',
    status: 'failed',
  },
  {
    id: 'invoice-follow-up',
    name: 'Invoice follow-up',
    trigger: 'New invoice',
    lastRun: 'Yesterday',
    status: 'active',
  },
]

export const recentActivity = [
  {
    id: 'activity-onboarding',
    workflowName: 'New customer onboarding',
    description: 'Completed all 4 actions',
    timestamp: '2 min ago',
    dateTime: '2026-12-13T17:55:00+05:30',
    status: 'success',
  },
  {
    id: 'activity-support',
    workflowName: 'Support ticket triage',
    description: 'Could not create a support ticket',
    timestamp: '14 min ago',
    dateTime: '2026-12-13T17:43:00+05:30',
    status: 'failed',
  },
  {
    id: 'activity-leads',
    workflowName: 'Sync new leads to CRM',
    description: 'Execution is in progress',
    timestamp: '3 hours ago',
    dateTime: '2026-12-13T14:57:00+05:30',
    status: 'running',
  },
  {
    id: 'activity-invoice',
    workflowName: 'Invoice follow-up',
    description: 'Sent a reminder email',
    timestamp: 'Yesterday',
    dateTime: '2026-12-12T16:20:00+05:30',
    status: 'success',
  },
]

export const quickActions = [
  {
    label: 'Create Workflow',
    description: 'Start a new automation',
    to: '/workflows/new',
    icon: 'plus',
  },
  {
    label: 'View Workflows',
    description: 'Browse your automations',
    to: '/workflows',
    icon: 'workflow',
  },
  {
    label: 'Execution History',
    description: 'Review recent workflow runs',
    to: '/executions',
    icon: 'executions',
  },
]
