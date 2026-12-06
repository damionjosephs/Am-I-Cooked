require('dotenv').config({ quiet: true });

const app = require('./app');

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, () => {
  console.log(`\n  Am I Cooked? running at http://localhost:${PORT}`);
  console.log(`  Gemini model: ${process.env.GEMINI_MODEL || '(default) gemini-3.5-flash'}`);
  if (!process.env.GEMINI_API_KEY) {
    console.warn('  ⚠  GEMINI_API_KEY is not set — /api/analysis will return 503 until it is configured.');
  }
  if (!process.env.GITHUB_TOKEN) {
    console.log('  ℹ  GITHUB_TOKEN not set — GitHub API limited to 60 requests/hour.');
  }
  console.log('');
});

// Gemini calls can take a while; keep the socket open longer than the AI timeout.
server.requestTimeout = 200_000;
