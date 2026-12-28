// Placeholder entry point; replaced by the HTTP and sign-in part.
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 3000);
createServer((_req, res) => res.writeHead(503).end('Propergander is still being printed.')).listen(port, () => {
  console.log(`http://localhost:${port}`);
});
