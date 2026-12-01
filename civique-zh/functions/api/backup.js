// Cloudflare Pages Function: /api/backup  (see server/admin-core.mjs: the database for a scheduled backup)
import { backup } from '../../server/admin-core.mjs';

export const onRequest = (context) => backup(context.request, context.env);
