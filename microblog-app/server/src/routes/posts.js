const express = require('express');
const { z } = require('zod');
const xss = require('xss');
const db = require('../db');
const logger = require('../logger');
const { authMiddleware, JWT_SECRET } = require('../middleware/auth');
const jwt = require('jsonwebtoken');

const router = express.Router();

const createPostSchema = z.object({
  content: z.string().min(1).max(280)
});

const feedSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.number().int().positive().optional()
});

async function getCurrentUserId(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return payload.sub;
  } catch (_) {
    return null;
  }
}

async function augmentPostsWithLikes(posts, currentUserId) {
  if (!posts || posts.length === 0) {
    return [];
  }

  const postIds = posts.map((post) => post.id);
  const likeCounts = await db('likes')
    .whereIn('post_id', postIds)
    .groupBy('post_id')
    .select('post_id')
    .count('* as likeCount');

  const likeCountMap = new Map(likeCounts.map((l) => [l.post_id, Number(l.likeCount)]));
  const likedByUserSet = new Set();

  if (currentUserId) {
    const liked = await db('likes')
      .whereIn('post_id', postIds)
      .andWhere('user_id', currentUserId)
      .select('post_id');
    liked.forEach((l) => likedByUserSet.add(l.post_id));
  }

  return posts.map((post) => ({
    ...post,
    likeCount: likeCountMap.get(post.id) || 0,
    likedByCurrentUser: currentUserId ? likedByUserSet.has(post.id) : false
  }));
}

async function augmentSinglePostWithLikes(post, currentUserId) {
  if (!post) return null;

  const likeRow = await db('likes').where({ post_id: post.id }).count('* as count').first();
  const likeCount = likeRow ? Number(likeRow.count) : 0;
  let likedByCurrentUser = false;

  if (currentUserId) {
    const userLike = await db('likes').where({ post_id: post.id, user_id: currentUserId }).first();
    likedByCurrentUser = !!userLike;
  }

  return {
    ...post,
    likeCount,
    likedByCurrentUser
  };
}

router.post('/posts', authMiddleware, async (req, res) => {
  try {
    const data = createPostSchema.parse(req.body);
    const trimmed = data.content.trim();
    if (!trimmed) {
      return res.status(400).json({ message: 'Content cannot be empty or whitespace only' });
    }

    const content = xss(trimmed);

    const [id] = await db('posts').insert({
      author_id: req.user.id,
      content,
      parent_id: null
    });

    logger.info({ event: 'post_created', postId: id, authorId: req.user.id }, 'Post created');

    const post = await db('posts').where({ id }).first();
    return res.status(201).json(post);
  } catch (error) {
    logger.error({ event: 'post_create_failed', error: error.message }, 'Post creation failed');
    if (error.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation failed', errors: error.errors });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/posts/:postId/replies', authMiddleware, async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const parentPost = await db('posts').where({ id: postId }).first();
    if (!parentPost) {
      return res.status(404).json({ message: 'Post not found' });
    }
    if (parentPost.parent_id !== null) {
      return res.status(400).json({ message: 'Replies to replies are not allowed' });
    }

    const data = createPostSchema.parse(req.body);
    const trimmed = data.content.trim();
    if (!trimmed) {
      return res.status(400).json({ message: 'Content cannot be empty or whitespace only' });
    }
    const content = xss(trimmed);

    const [id] = await db('posts').insert({
      author_id: req.user.id,
      content,
      parent_id: parentPost.id
    });

    logger.info({ event: 'reply_created', replyId: id, parentId: parentPost.id }, 'Reply created');

    const reply = await db('posts').where({ id }).first();
    return res.status(201).json(reply);
  } catch (error) {
    logger.error({ event: 'reply_create_failed', error: error.message }, 'Reply creation failed');
    if (error.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation failed', errors: error.errors });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/posts/:postId', async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const post = await db('posts')
      .leftJoin('users', 'posts.author_id', 'users.id')
      .select(
        'posts.*',
        'users.username as author_username',
        'users.display_name as author_display_name',
        db.raw('(select count(*) from posts as replies where replies.parent_id = posts.id) as replyCount')
      )
      .where('posts.id', postId)
      .first();

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const currentUserId = await getCurrentUserId(req);
    const postWithLikes = await augmentSinglePostWithLikes(post, currentUserId);

    const repliesRaw = await db('posts')
      .leftJoin('users', 'posts.author_id', 'users.id')
      .select(
        'posts.*',
        'users.username as author_username',
        'users.display_name as author_display_name',
        db.raw('(select count(*) from posts as replies where replies.parent_id = posts.id) as replyCount')
      )
      .where('posts.parent_id', postId)
      .orderBy('posts.created_at', 'asc');

    const replies = await augmentPostsWithLikes(repliesRaw, currentUserId);

    return res.status(200).json({ post: postWithLikes, replies });
  } catch (error) {
    logger.error({ event: 'post_get_failed', error: error.message }, 'Get post failed');
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.delete('/posts/:postId', authMiddleware, async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const post = await db('posts').where({ id: postId }).first();
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    if (post.author_id !== req.user.id) {
      return res.status(403).json({ message: 'Forbidden: only author can delete' });
    }

    await db('posts').where({ id: postId }).del();

    logger.info({ event: 'post_deleted', postId, userId: req.user.id }, 'Post deleted');

    return res.status(204).send();
  } catch (error) {
    logger.error({ event: 'post_delete_failed', error: error.message }, 'Delete post failed');
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/posts/:postId/like', authMiddleware, async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const post = await db('posts').where({ id: postId }).first();
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    if (post.author_id === req.user.id) {
      return res.status(403).json({ message: 'Users cannot like their own posts' });
    }

    await db('likes')
      .insert({ user_id: req.user.id, post_id: postId })
      .onConflict(['user_id', 'post_id'])
      .ignore();

    const likeCountRow = await db('likes').where({ post_id: postId }).count('* as count').first();
    const likeCount = likeCountRow ? Number(likeCountRow.count) : 0;

    logger.info({ event: 'post_liked', postId, userId: req.user.id }, 'Post liked');

    return res.status(200).json({ postId, likeCount });
  } catch (error) {
    logger.error({ event: 'post_like_failed', error: error.message }, 'Like post failed');
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/posts/:postId/unlike', authMiddleware, async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const post = await db('posts').where({ id: postId }).first();
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    await db('likes').where({ user_id: req.user.id, post_id: postId }).del();

    const likeCountRow = await db('likes').where({ post_id: postId }).count('* as count').first();
    const likeCount = likeCountRow ? Number(likeCountRow.count) : 0;

    logger.info({ event: 'post_unliked', postId, userId: req.user.id }, 'Post unliked');

    return res.status(200).json({ postId, likeCount });
  } catch (error) {
    logger.error({ event: 'post_unlike_failed', error: error.message }, 'Unlike post failed');
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/feed', async (req, res) => {
  try {
    const query = feedSchema.parse({
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      cursor: req.query.cursor ? Number(req.query.cursor) : undefined
    });

    const limit = query.limit || 20;
    const cursor = query.cursor;

    let q = db('posts')
      .leftJoin('users', 'posts.author_id', 'users.id')
      .select(
        'posts.*',
        'users.username as author_username',
        'users.display_name as author_display_name',
        db.raw('(select count(*) from posts as replies where replies.parent_id = posts.id) as replyCount')
      )
      .where('posts.parent_id', null)
      .orderBy('posts.id', 'desc')
      .limit(limit + 1);

    if (cursor) {
      q = q.where('posts.id', '<', cursor);
    }

    const rows = await q;
    const hasMore = rows.length > limit;

    const results = rows.slice(0, limit);
    const currentUserId = await getCurrentUserId(req);
    const enriched = await augmentPostsWithLikes(results, currentUserId);
    const nextCursor = hasMore ? results[results.length - 1].id : null;

    return res.status(200).json({ posts: enriched, nextCursor, hasMore });
  } catch (error) {
    logger.error({ event: 'feed_get_failed', error: error.message }, 'Get feed failed');
    if (error.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation failed', errors: error.errors });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.get('/users/:username/posts', async (req, res) => {
  try {
    const username = xss(req.params.username.trim()).toLowerCase();
    const user = await db('users').whereRaw('lower(username) = ?', [username]).first();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const query = feedSchema.parse({
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      cursor: req.query.cursor ? Number(req.query.cursor) : undefined
    });

    const limit = query.limit || 20;
    const cursor = query.cursor;

    let q = db('posts')
      .leftJoin('users', 'posts.author_id', 'users.id')
      .select(
        'posts.*',
        'users.username as author_username',
        'users.display_name as author_display_name',
        db.raw('(select count(*) from posts as replies where replies.parent_id = posts.id) as replyCount')
      )
      .where('posts.author_id', user.id)
      .orderBy('posts.id', 'desc')
      .limit(limit + 1);

    if (cursor) {
      q = q.where('posts.id', '<', cursor);
    }

    const rows = await q;
    const hasMore = rows.length > limit;
    const results = rows.slice(0, limit);
    const currentUserId = await getCurrentUserId(req);
    const enriched = await augmentPostsWithLikes(results, currentUserId);
    const nextCursor = hasMore ? results[results.length - 1].id : null;

    return res.status(200).json({ posts: enriched, nextCursor, hasMore });
  } catch (error) {
    logger.error({ event: 'user_posts_get_failed', error: error.message }, 'Get user posts failed');
    if (error.name === 'ZodError') {
      return res.status(400).json({ message: 'Validation failed', errors: error.errors });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
