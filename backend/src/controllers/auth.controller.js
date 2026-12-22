import {
  getUserById,
  loginUser,
  registerUser,
} from '../services/auth.service.js'

export async function register(request, response, next) {
  try {
    const result = await registerUser(request.body)
    response.status(201).json({
      success: true,
      data: result,
    })
  } catch (error) {
    next(error)
  }
}

export async function login(request, response, next) {
  try {
    const result = await loginUser(request.body)
    response.status(200).json({
      success: true,
      data: result,
    })
  } catch (error) {
    next(error)
  }
}

export async function me(request, response, next) {
  try {
    const user = await getUserById(request.user.id)
    response.status(200).json({
      success: true,
      data: { user },
    })
  } catch (error) {
    next(error)
  }
}
