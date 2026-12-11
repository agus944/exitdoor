// Vercel Function entry point. Routing stays in the shared server handler,
// so local `npm start` and the deployed API behave identically.
import { handler } from '../server.mjs';

export default handler;
