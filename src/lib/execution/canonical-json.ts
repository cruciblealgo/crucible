export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function canonicalNumber(value: number): string {
  if (Object.is(value, -0) || value === 0) return '0';
  if (Number.isInteger(value) && Math.abs(value) < 1e21) return `${value}e0`;
  const [mantissa, exponent] = value.toExponential().split('e');
  const sign = mantissa.startsWith('-') ? '-' : '';
  const digits = mantissa.replace('-', '').replace('.', '').replace(/0+$/, '') || '0';
  return `${sign}${digits}e${Number(exponent)}`;
}

function assertUnicode(value: string, path: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xD800 && code <= 0xDBFF) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xDC00 && next <= 0xDFFF)) throw new Error(`CANONICAL_JSON_INVALID: ${path} contains an unpaired surrogate.`);
      index += 1;
    } else if (code >= 0xDC00 && code <= 0xDFFF) {
      throw new Error(`CANONICAL_JSON_INVALID: ${path} contains an unpaired surrogate.`);
    }
  }
}

/** Canonical JSON for cross-language identity: UTF-16 key order, JSON numbers,
 * compact arrays/objects, and no undefined/function/symbol/bigint values. */
export function canonicalizeJson(value: unknown, path = '$'): JsonValue | undefined {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    if (typeof value === 'string') assertUnicode(value, path);
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`CANONICAL_JSON_INVALID: ${path} must be finite.`);
    return Object.is(value, -0) ? 0 : value;
  }
  if (Array.isArray(value)) return value.map((item, index) => {
    const normalized = canonicalizeJson(item, `${path}/${index}`);
    if (normalized === undefined) throw new Error(`CANONICAL_JSON_INVALID: ${path}/${index} is undefined.`);
    return normalized;
  });
  if (typeof value === 'object') {
    const output: Record<string, JsonValue> = Object.create(null);
    const entries = Object.entries(value as Record<string, unknown>);
    for (const [key] of entries) assertUnicode(key, path);
    entries.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
    for (const [key, item] of entries) {
      const normalized = canonicalizeJson(item, `${path}/${key}`);
      if (normalized !== undefined) output[key] = normalized;
    }
    return output;
  }
  throw new Error(`CANONICAL_JSON_INVALID: ${path} is not a JSON value.`);
}

export function canonicalJson(value: unknown): string {
  // Serialize explicitly. Numbers use a normalized sign*digits*10^exponent
  // representation, so language-specific exponent formatting cannot diverge.
  function render(item: JsonValue): string {
    if (item === null) return 'null';
    if (typeof item === 'boolean' || typeof item === 'string') return JSON.stringify(item);
    if (typeof item === 'number') return `{"$crucibleNumber":${JSON.stringify(canonicalNumber(item))}}`;
    if (Array.isArray(item)) return `[${item.map(render).join(',')}]`;
    return `{${Object.entries(item).map(([key, child]) => `${JSON.stringify(key)}:${render(child)}`).join(',')}}`;
  }
  const normalized = canonicalizeJson(value);
  if (normalized === undefined) throw new Error('CANONICAL_JSON_INVALID: root is undefined.');
  return render(normalized);
}
