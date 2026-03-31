const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const xss = require('xss');
const db = require('../db');
const logger = require('../logger');
const { JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

const registerSchema = z.object({
  username: z.string().min(3).max(50),
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  display_name: z.string().min(1).max(100),
  bio: z.string().max(160).optional()
});

const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128)
});

router.post('/register', async (req, res) => {
  try {
    const data = registerSchema.parse(req.body);
    const username = xss(data.username.trim()).toLowerCase();
    const email = xss(data.email.trim()).toLowerCase();
    const display_name = xss(data.display_name.trim());

    const existingUser = await db('users')
      .whereRaw('lower(username) = ?', [username])
      .orWhereRaw('lower(email) = ?', [email])
      .first();

    if (existingUser) {
      return res.status(409).json({ message: 'Username or email already in use' });
    }

    const password_hash = await bcrypt.hash(data.password, 12);

    const bio = data.bio ? xss(data.bio.trim()) : null;

    const [id] = await db('users').insert({
      username,
      email,
      password_hash,
      display_name,
      bio
    });

    logger.info({ event: 'user_registered', userId: id, username, email }, 'User registered');

    return res.status(201).json({ id, username, email, display_name });
  } catch (error) {
    logger.error({ event: 'register_failed', error: error.message }, 'Registration failed');
    if (error.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation failed', errors: error.errors });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const data = loginSchema.parse(req.body);
    const email = xss(data.email.trim()).toLowerCase();

    const user = await db('users').whereRaw('lower(email) = ?', [email]).first();
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const validPassword = await bcrypt.compare(data.password, user.password_hash);
    if (!validPassword) {
      logger.warn({ event: 'login_failed', userId: user.id }, 'Login failed - invalid password');
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign({ sub: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });

    logger.info({ event: 'login_success', userId: user.id, username: user.username }, 'Login successful');

    return res.status(200).json({ token });
  } catch (error) {
    logger.error({ event: 'login_error', error: error.message }, 'Login error');
    if (error.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation failed', errors: error.errors });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
