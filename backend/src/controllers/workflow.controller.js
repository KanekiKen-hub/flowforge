import {
  createWorkflow,
  deleteWorkflow,
  getWorkflow,
  listWorkflows,
  saveWorkflowDefinition,
  updateWorkflow,
} from '../services/workflow.service.js'

export async function create(request, response, next) {
  try {
    const workflow = await createWorkflow(request.user.id, request.body)
    response.status(201).json({ success: true, data: { workflow } })
  } catch (error) {
    next(error)
  }
}

export async function list(request, response, next) {
  try {
    const result = await listWorkflows(request.user.id, request.query)
    response.status(200).json({ success: true, data: result })
  } catch (error) {
    next(error)
  }
}

export async function getOne(request, response, next) {
  try {
    const workflow = await getWorkflow(request.user.id, request.params.id)
    response.status(200).json({ success: true, data: { workflow } })
  } catch (error) {
    next(error)
  }
}

export async function update(request, response, next) {
  try {
    const workflow = await updateWorkflow(
      request.user.id,
      request.params.id,
      request.body,
    )
    response.status(200).json({ success: true, data: { workflow } })
  } catch (error) {
    next(error)
  }
}

export async function saveDefinition(request, response, next) {
  try {
    const workflow = await saveWorkflowDefinition(
      request.user.id,
      request.params.id,
      request.body,
    )
    response.status(200).json({ success: true, data: { workflow } })
  } catch (error) {
    next(error)
  }
}

export async function remove(request, response, next) {
  try {
    await deleteWorkflow(request.user.id, request.params.id)
    response.status(204).send()
  } catch (error) {
    next(error)
  }
}
