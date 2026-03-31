const express = require('express');
const { z } = require('zod');
const xss = require('xss');
const db = require('../db');
const logger = require('../logger');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

const updateProfileSchema = z.object({
  display_name: z.string().min(1).max(100).optional(),
  bio: z.string().max(160).optional()
}).refine(data => Object.keys(data).length > 0, { message: 'At least one field must be provided for update' });

router.get('/me', authMiddleware, async (req, res) => {
  const user = req.user;
  return res.status(200).json({
    id: user.id,
    username: user.username,
    email: user.email,
    display_name: user.display_name,
    bio: user.bio
  });
});

router.get('/users/:username', async (req, res) => {
  const username = xss(req.params.username.trim()).toLowerCase();

  const user = await db('users').whereRaw('lower(username) = ?', [username]).first();
  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  return res.status(200).json({
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    bio: user.bio,
    created_at: user.created_at
  });
});

router.patch('/me', authMiddleware, async (req, res) => {
  try {
    const payload = updateProfileSchema.parse(req.body);
    const updates = {};

    if (payload.display_name !== undefined) {
      updates.display_name = xss(payload.display_name.trim());
    }
    if (payload.bio !== undefined) {
      updates.bio = xss(payload.bio.trim());
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'No valid fields to update' });
    }

    updates.updated_at = new Date().toISOString();

    await db('users').where({ id: req.user.id }).update(updates);

    const updatedUser = await db('users').where({ id: req.user.id }).first();

    logger.info({ event: 'profile_updated', userId: req.user.id }, 'Profile updated');

    return res.status(200).json({
      id: updatedUser.id,
      username: updatedUser.username,
      display_name: updatedUser.display_name,
      bio: updatedUser.bio,
      updated_at: updatedUser.updated_at
    });
  } catch (error) {
    logger.error({ event: 'profile_update_failed', error: error.message }, 'Profile update failed');
    if (error.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation failed', errors: error.errors });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
