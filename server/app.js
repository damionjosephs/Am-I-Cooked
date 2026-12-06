const path = require('path');
const express = require('express');
const cors = require('cors');

const analysisRoutes = require('./routes/analysis.routes');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');

const app = express();

app.disable('x-powered-by');

// The frontend is served from this same origin, so CORS is only needed when
// a separate origin is explicitly configured (e.g. a deployed static site).
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map((o) => o.trim()) }));
}

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

app.use('/api', analysisRoutes);

app.use(express.static(path.join(__dirname, '..', 'client'), { extensions: ['html'] }));

app.use('/api', notFoundHandler);
app.use(errorHandler);

module.exports = app;
