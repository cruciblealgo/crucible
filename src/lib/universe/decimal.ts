import { z } from 'zod';

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TEN = BigInt(10);

function powerOfTen(exponent: number): bigint {
  if (!Number.isSafeInteger(exponent) || exponent < 0 || exponent > 36) throw new Error('DECIMAL_SCALE_UNSUPPORTED');
  let result = ONE;
  for (let index = 0; index < exponent; index += 1) result *= TEN;
  return result;
}

export type DecimalLike = Decimal | string | number | bigint;

/** Exact scaled-integer decimal arithmetic. Division uses explicit half-up precision. */
export class Decimal {
  private coefficient: bigint;
  private scale: number;

  static fromParts(coefficient: bigint, scale: number): Decimal {
    if (!Number.isSafeInteger(scale) || scale < 0 || scale > 36) throw new Error('DECIMAL_SCALE_UNSUPPORTED');
    const instance = Object.create(Decimal.prototype) as Decimal;
    instance.coefficient = coefficient;
    instance.scale = scale;
    return instance;
  }

  constructor(value: DecimalLike) {
    if (value instanceof Decimal) { this.coefficient = value.coefficient; this.scale = value.scale; return; }
    if (typeof value === 'bigint') { this.coefficient = value; this.scale = 0; return; }
    const text = String(value);
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
    if (!match || (match[3]?.length || 0) > 18) throw new Error(`DECIMAL_INVALID: ${text}`);
    this.scale = match[3]?.length || 0;
    const coefficient = BigInt(`${match[2]}${match[3] || ''}`);
    this.coefficient = match[1] === '-' ? -coefficient : coefficient;
  }

  static zero() { return new Decimal(0); }

  private align(other: Decimal): [bigint, bigint, number] {
    const scale = Math.max(this.scale, other.scale);
    return [this.coefficient * powerOfTen(scale - this.scale), other.coefficient * powerOfTen(scale - other.scale), scale];
  }

  add(other: DecimalLike): Decimal { const [a, b, scale] = this.align(new Decimal(other)); return Decimal.fromParts(a + b, scale); }
  sub(other: DecimalLike): Decimal { const [a, b, scale] = this.align(new Decimal(other)); return Decimal.fromParts(a - b, scale); }

  mul(other: DecimalLike): Decimal {
    const right = new Decimal(other);
    return Decimal.fromParts(this.coefficient * right.coefficient, this.scale + right.scale);
  }

  div(other: DecimalLike, precision = 18): Decimal {
    const right = new Decimal(other);
    if (right.coefficient === ZERO) throw new Error('DIVIDE_BY_ZERO');
    if (!Number.isSafeInteger(precision) || precision < 0 || precision > 18) throw new Error('DECIMAL_PRECISION_INVALID');
    const numerator = this.coefficient * powerOfTen(right.scale + precision);
    const denominator = right.coefficient * powerOfTen(this.scale);
    const negative = (numerator < ZERO) !== (denominator < ZERO);
    const quotient = numerator / denominator;
    const remainder = numerator % denominator;
    const twiceRemainder = (remainder < ZERO ? -remainder : remainder) * BigInt(2);
    const absoluteDenominator = denominator < ZERO ? -denominator : denominator;
    const rounded = twiceRemainder >= absoluteDenominator ? quotient + (negative ? -ONE : ONE) : quotient;
    return Decimal.fromParts(rounded, precision);
  }

  isMultipleOf(other: DecimalLike): boolean {
    const right = new Decimal(other);
    if (right.coefficient === ZERO) throw new Error('DIVIDE_BY_ZERO');
    return (this.coefficient * powerOfTen(right.scale)) % (right.coefficient * powerOfTen(this.scale)) === ZERO;
  }

  floorDiv(other: DecimalLike): bigint {
    const right = new Decimal(other);
    if (right.coefficient <= ZERO) throw new Error('DIVIDE_BY_ZERO');
    if (this.coefficient < ZERO) throw new Error('FLOOR_DIVIDEND_NEGATIVE');
    const numerator = this.coefficient * powerOfTen(right.scale);
    const denominator = right.coefficient * powerOfTen(this.scale);
    return numerator / denominator;
  }

  cmp(other: DecimalLike): number { const [a, b] = this.align(new Decimal(other)); return a < b ? -1 : a > b ? 1 : 0; }
  gt(other: DecimalLike) { return this.cmp(other) > 0; }
  gte(other: DecimalLike) { return this.cmp(other) >= 0; }
  lt(other: DecimalLike) { return this.cmp(other) < 0; }
  lte(other: DecimalLike) { return this.cmp(other) <= 0; }
  static max(left: Decimal, right: Decimal): Decimal { return left.cmp(right) >= 0 ? left : right; }
  static min(left: Decimal, right: Decimal): Decimal { return left.cmp(right) <= 0 ? left : right; }
  abs(): Decimal { return this.coefficient < ZERO ? Decimal.fromParts(-this.coefficient, this.scale) : this; }

  toString(): string {
    const negative = this.coefficient < ZERO;
    const digits = (negative ? -this.coefficient : this.coefficient).toString().padStart(this.scale + 1, '0');
    const whole = this.scale === 0 ? digits : digits.slice(0, -this.scale);
    const fractionDigits = this.scale === 0 ? '' : digits.slice(-this.scale).replace(/0+$/, '');
    const fraction = fractionDigits ? `.${fractionDigits}` : '';
    return `${negative ? '-' : ''}${whole}${fraction}`;
  }
}

export const decimalSchema = z.string().regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/).refine(value => {
  try { new Decimal(value); return true; } catch { return false; }
});
export type DecimalString = z.infer<typeof decimalSchema>;
