const BACKEND_URL =
  process.env.REACT_APP_BACKEND_URL || "https://secure-voting-system-ybp8.onrender.com";

export const api = async (path, { method = "GET", body, headers = {} } = {}) => {
  const res = await fetch(`${BACKEND_URL}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json", ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
};
