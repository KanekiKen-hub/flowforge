import {
  getWorkflowSchedule,
  saveWorkflowSchedule,
} from '../services/workflowSchedule.service.js'

export async function getOne(request, response, next) {
  try {
    const schedule = await getWorkflowSchedule(
      request.user.id,
      request.params.id,
    )
    response.status(200).json({ success: true, data: { schedule } })
  } catch (error) {
    next(error)
  }
}

export async function save(request, response, next) {
  try {
    const schedule = await saveWorkflowSchedule(
      request.user.id,
      request.params.id,
      request.body,
    )
    response.status(200).json({ success: true, data: { schedule } })
  } catch (error) {
    next(error)
  }
}
