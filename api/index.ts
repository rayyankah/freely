import { app } from '../server/app.js';

// Vercel sends every /api/* request here (see vercel.json).
export default {
  fetch(request: Request) {
    return app(request);
  },
};
