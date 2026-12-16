import { z } from 'zod';

const corporateActionBase = z.object({
  id: z.string().min(1), instrument_id: z.string().regex(/^US:[A-Z][A-Z0-9.-]{0,14}$/),
  ex_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  source: z.literal('ALPACA'), raw_response_sha256: z.string().regex(/^sha256:[a-f0-9]{64}$/),
});

export const UsCorporateActionSchema = z.discriminatedUnion('action_type', [
  corporateActionBase.extend({ action_type: z.literal('DIVIDEND'), cash_amount: z.number().finite().positive() }).strict(),
  corporateActionBase.extend({ action_type: z.literal('SPLIT'), ratio: z.number().finite().positive(), split_numerator: z.number().int().positive(), split_denominator: z.number().int().positive() }).strict(),
  corporateActionBase.extend({ action_type: z.literal('SPINOFF'), ratio: z.number().finite().positive() }).strict(),
  corporateActionBase.extend({ action_type: z.literal('MERGER'), target_instrument_id: z.string().regex(/^US:[A-Z][A-Z0-9.-]{0,14}$/) }).strict(),
  corporateActionBase.extend({ action_type: z.literal('SYMBOL_CHANGE'), target_instrument_id: z.string().regex(/^US:[A-Z][A-Z0-9.-]{0,14}$/) }).strict(),
]);

export const UsDelistingSchema = z.object({
  instrument_id: z.string().regex(/^US:[A-Z][A-Z0-9.-]{0,14}$/),
  delisting_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.enum(['ACQUISITION', 'MERGER', 'BANKRUPTCY', 'EXCHANGE_ACTION', 'OTHER']),
  successor_instrument_id: z.string().regex(/^US:[A-Z][A-Z0-9.-]{0,14}$/).optional(),
  source: z.literal('ALPACA'),
  raw_response_sha256: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();

export function validateCorporateActionTimeline(
  actions: z.infer<typeof UsCorporateActionSchema>[],
  instrumentId: string,
) {
  const parsed = z.array(UsCorporateActionSchema).parse(actions);
  let previous = '';
  for (const action of parsed) {
    if (action.instrument_id !== instrumentId) throw new Error('CORPORATE_ACTION_IDENTITY_INVALID: instrument identity mismatch.');
    if (action.ex_date < previous) throw new Error('CORPORATE_ACTION_TIMELINE_INVALID: actions must be sorted by ex-date.');
    if (action.action_type === 'DIVIDEND' && action.cash_amount === undefined) throw new Error('CORPORATE_ACTION_TIMELINE_INVALID: dividend cash amount is required.');
    if (action.action_type === 'SPLIT' && (action.ratio === undefined || action.split_numerator === undefined || action.split_denominator === undefined || action.ratio <= 1 || Math.abs(action.ratio - action.split_numerator / action.split_denominator) > 1e-12)) throw new Error('CORPORATE_ACTION_TIMELINE_INVALID: only forward splits with exact numerator/denominator are supported.');
    if (action.action_type === 'SPINOFF' && action.ratio === undefined) throw new Error('CORPORATE_ACTION_TIMELINE_INVALID: spinoff ratio is required.');
    previous = action.ex_date;
  }
  return parsed;
}

export function validateDelistings(delistings: unknown, instrumentId: string) {
  const parsed = z.array(UsDelistingSchema).parse(delistings);
  if (parsed.some(item => item.instrument_id !== instrumentId)) throw new Error('DELISTING_IDENTITY_INVALID: instrument identity mismatch.');
  return parsed;
}
