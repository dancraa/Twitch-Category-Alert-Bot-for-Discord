export class HttpError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// Returns the parsed JSON body, or the raw text when the body is not JSON (or empty).
export async function readBody(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function describeError(error) {
  const parts = [error.message];
  if (error.status) parts.push(`(HTTP ${error.status})`);
  if (error.body) parts.push(typeof error.body === 'string' ? error.body : JSON.stringify(error.body));
  return parts.join(' ');
}
