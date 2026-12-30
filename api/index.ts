// Explicit extension is required: the Vercel function runs as ESM, which does not resolve directory imports.
import app from '../server.js';

export default app;
