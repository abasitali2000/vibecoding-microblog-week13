const express = require('express');
const cors = require('cors');
const logger = require('./logger');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const postsRoutes = require('./routes/posts');

const app = express();

// Basic middleware
app.use(cors());
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  logger.info({ event: 'http_request', method: req.method, path: req.path, query: req.query }, 'Incoming request');
  next();
});

app.use('/api', authRoutes);
app.use('/api', userRoutes);
app.use('/api', postsRoutes);

// Temporary debug route for runtime version information
app.get('/api/debug/node', (req, res) => {
  res.status(200).json({ version: process.version, modules: process.versions.modules, execPath: process.execPath });
});

app.use((req, res) => {
  res.status(404).json({ message: 'Not found' });
});

app.use((err, req, res, next) => {
  logger.error({ event: 'unhandled_error', error: err.message }, 'Unhandled error');
  res.status(500).json({ message: 'Internal server error' });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    logger.info({ event: 'server_started', port: PORT }, `Server started on port ${PORT}`);
  });
}

module.exports = app;
