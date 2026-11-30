import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { resolveWebDist } from './static.js';

const app = createApp({ webDist: resolveWebDist() });
const port = Number(process.env.PORT ?? 8080);
serve({ fetch: app.fetch, port }, info => console.log(`api listening on :${info.port}`));
