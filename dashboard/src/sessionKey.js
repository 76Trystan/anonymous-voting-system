export const KEY_LENGTH = 8;
export const CODE_LENGTH = 6;

// Uppercase and drop anything outside the alphabet (no 0/O or 1/I)
const clean = (value, length) =>
  value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, length);

const group = (value, size) =>
  value.length > size ? `${value.slice(0, size)}-${value.slice(size)}` : value;

export const cleanKey = (value) => clean(value, KEY_LENGTH);
export const formatKey = (key) => group(key, 4);

export const cleanCode = (value) => clean(value, CODE_LENGTH);
export const formatCode = (code) => group(code, 3);
