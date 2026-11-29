// Cloudflare Pages Function: /api/partner  (see server/partner-core.mjs)
import { partner } from '../../server/partner-core.mjs';

export const onRequest = (context) => partner(context.request, context.env);
