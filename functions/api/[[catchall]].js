import { errorResponse } from '../../lib/http.js'

export const onRequest = () => errorResponse('Không tìm thấy.', 404)
