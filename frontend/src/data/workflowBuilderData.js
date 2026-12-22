
export const triggerTypes = [
  {
    id: 'webhook',
    name: 'Webhook',
    description: 'Start when an external service sends an event.',
    icon: 'webhook',
  },
  {
    id: 'scheduled',
    name: 'Scheduled Trigger',
    description: 'Start on a recurring time-based schedule.',
    icon: 'schedule',
  },
  {
    id: 'form-submission',
    name: 'Form Submission',
    description: 'Start when someone submits a form.',
    icon: 'form',
  },
  {
    id: 'new-user-signup',
    name: 'New User Signup',
    description: 'Start when a new user joins your workspace.',
    icon: 'user',
  },
]

export const conditionFields = [
  { value: 'customer_plan', label: 'Customer plan' },
  { value: 'order_total', label: 'Order total' },
  { value: 'email_address', label: 'Email address' },
  { value: 'item_count', label: 'Item count' },
]

export const conditionOperators = [
  { value: 'equals', label: 'Equals' },
  { value: 'not-equals', label: 'Does not equal' },
  { value: 'greater-than', label: 'Greater than' },
  { value: 'less-than', label: 'Less than' },
]

export const actionTypes = [
  {
    id: 'send-email',
    name: 'Send Email',
    description: 'Prepare an email notification.',
    icon: 'email',
  },
  {
    id: 'send-notification',
    name: 'Send Notification',
    description: 'Prepare an in-app notification.',
    icon: 'notification',
  },
  {
    id: 'create-database-record',
    name: 'Create Database Record',
    description: 'Configure a sample record to create.',
    icon: 'database',
  },
  {
    id: 'http-request',
    name: 'HTTP Request',
    description: 'Configure a sample outgoing request.',
    icon: 'http',
  },
  {
    id: 'transform',
    name: 'Transform Data',
    description: 'Set, rename, remove, copy or calculate JSON values.',
    icon: 'transform',
  },
]

export const actionConfigurationDefaults = {
  'send-email': {
    recipient: '',
    subject: '',
  },
  'send-notification': {
    message: '',
  },
  'create-database-record': {
    tableName: 'customers',
    recordInfo: '',
  },
  'http-request': {
    method: 'POST',
    endpoint: '',
    url: '',
    headers: [],
    queryParams: [],
    body: '{}',
    timeout: 10000,
  },
  'transform': {
    operations: [],
  },
}
