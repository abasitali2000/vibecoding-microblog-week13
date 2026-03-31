const jwt = require('jsonwebtoken');
const db = require('../db');
const logger = require('../logger');

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-to-secure';

async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Missing or invalid authorization header' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await db('users').where({ id: payload.sub }).first();
    if (!user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    req.user = {
      id: user.id,
      username: user.username,
      email: user.email,
      display_name: user.display_name,
      bio: user.bio
    };

    logger.info({ event: 'auth_success', userId: user.id, username: user.username }, 'JWT auth successful');
    next();
  } catch (error) {
    logger.warn({ event: 'auth_failed', error: error.message }, 'JWT auth failed');
    return res.status(401).json({ message: 'Invalid token' });
  }
}

module.exports = { authMiddleware, JWT_SECRET };
