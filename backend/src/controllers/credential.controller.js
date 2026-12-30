import {
  createCredential,
  deleteCredential,
  getCredential,
  getCredentialProviders,
  listCredentials,
  updateCredential,
} from '../services/credential.service.js'

export async function providers(_request, response, next) {
  try {
    response.status(200).json({
      success: true,
      data: { providers: getCredentialProviders() },
    })
  } catch (error) {
    next(error)
  }
}

export async function list(request, response, next) {
  try {
    const credentials = await listCredentials(request.user.id)
    response.status(200).json({ success: true, data: { credentials } })
  } catch (error) {
    next(error)
  }
}

export async function getOne(request, response, next) {
  try {
    const credential = await getCredential(request.user.id, request.params.id)
    response.status(200).json({ success: true, data: { credential } })
  } catch (error) {
    next(error)
  }
}

export async function create(request, response, next) {
  try {
    const credential = await createCredential(request.user.id, request.body)
    response.status(201).json({ success: true, data: { credential } })
  } catch (error) {
    next(error)
  }
}

export async function update(request, response, next) {
  try {
    const credential = await updateCredential(
      request.user.id,
      request.params.id,
      request.body,
    )
    response.status(200).json({ success: true, data: { credential } })
  } catch (error) {
    next(error)
  }
}

export async function remove(request, response, next) {
  try {
    await deleteCredential(request.user.id, request.params.id)
    response.status(204).send()
  } catch (error) {
    next(error)
  }
}
