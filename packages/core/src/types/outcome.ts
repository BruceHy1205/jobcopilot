import { z } from 'zod';

/** Local-only application outcome. Hosted aggregation is a server concern. */
export const ApplicationStatusSchema = z.enum([
  'saved',
  'applied',
  'interviewed',
  'rejected',
  'offer',
  'withdrawn',
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;
