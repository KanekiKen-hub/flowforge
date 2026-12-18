export function notFoundMiddleware(request, response) {
  response.status(404).json({
    success: false,
    error: {
      message: `Route not found: ${request.method} ${request.originalUrl}`,
      statusCode: 404,
    },
  })
}
