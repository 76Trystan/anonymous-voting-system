export const KEY_LENGTH = 8;

// Uppercase and drop anything outside the key alphabet (no 0/O or 1/I)
export const cleanKey = (value) =>
  value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, KEY_LENGTH);

export const formatKey = (key) => (key.length > 4 ? `${key.slice(0, 4)}-${key.slice(4)}` : key);
