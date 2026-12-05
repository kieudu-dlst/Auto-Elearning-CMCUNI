export class ApiError extends Error {
  constructor(code) { super(code); this.code = code; }
}

// Chưa có hợp đồng API được xác minh. Không suy đoán URL, method,
// cơ chế xác thực, schema hay phân trang từ tên enrolled?timeSort=true.
// Chưa thực hiện fetch: credentials: 'include' không chứng minh cookie đủ
// để xác thực. Adapter thật cần dùng cơ chế đã xác minh của trang trong
// MAIN world khi cần, không chuyển bí mật về popup hoặc lưu lại.
export async function loadEnrolledCourses(connection) {
  if (!connection?.tabId || connection.origin !== 'https://elearning.cmcu.edu.vn') {
    throw new ApiError('INVALID_CONNECTION');
  }
  throw new ApiError('API_NOT_CONFIGURED');
}

// Hợp đồng dữ liệu trung gian cho adapter thật:
// { courses: [{ name: string, id?: string|number, code?: string|number }],
//   total: number|null, complete: boolean }
// total=null nếu API không trả tổng đáng tin cậy. complete chỉ true sau
// khi đã xác minh hết trang; không dùng courses.length làm tổng ngầm định.
export function validateCourseResult(result) {
  const scalar = value => typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value));
  if (!result || !Array.isArray(result.courses) ||
      typeof result.complete !== 'boolean' ||
      !(result.total === null || (Number.isSafeInteger(result.total) && result.total >= 0)) ||
      result.courses.some(course => !course || typeof course.name !== 'string' ||
        (course.id !== undefined && !scalar(course.id)) ||
        (course.code !== undefined && !scalar(course.code))) ||
      (result.total !== null && (result.total < result.courses.length ||
        (result.complete && result.total !== result.courses.length)))) {
    throw new ApiError('INVALID_RESPONSE');
  }
  return result;
}
