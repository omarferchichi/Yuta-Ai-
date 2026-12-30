export class ApiResponseError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = status;
  }
}

/**
 * Parses a fetch Response as JSON without throwing raw parser errors such as
 * "Unexpected token '<'" or "Unexpected end of JSON input". When the server
 * returns HTML (for example an index.html fallback or a proxy error page) or an
 * empty body, callers get a clear Arabic message with the HTTP status instead.
 */
export async function readJson<T>(resp: Response): Promise<T> {
  const text = await resp.text();

  if (!text.trim()) {
    throw new ApiResponseError(
      `الخادم أرجع استجابة فارغة (رمز ${resp.status}). قد يكون مسار الـ API غير منشور أو تعطل الخادم.`,
      resp.status,
    );
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    const contentType = resp.headers.get('content-type') || '';
    const looksLikeHtml = contentType.includes('text/html') || /^\s*</.test(text);
    if (looksLikeHtml) {
      throw new ApiResponseError(
        `الخادم أرجع صفحة HTML بدلاً من JSON (رمز ${resp.status}). غالباً مسار الـ API غير مربوط بالخادم بشكل صحيح.`,
        resp.status,
      );
    }
    if (resp.status === 504 || resp.status === 502 || resp.status === 503) {
      throw new ApiResponseError(
        'استغرق الخادم وقتاً أطول من اللازم ولم يكمل الطلب. أعد المحاولة بوصف أقصر.',
        resp.status,
      );
    }
    throw new ApiResponseError(
      `تعذر قراءة استجابة الخادم بصيغة JSON (رمز ${resp.status}).`,
      resp.status,
    );
  }
}
