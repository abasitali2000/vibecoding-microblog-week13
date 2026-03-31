const request = require('supertest');
const app = require('../src/server');
const db = require('../src/db');

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  await db.migrate.rollback({}, true);
  await db.migrate.latest();
});

beforeEach(async () => {
  await db('posts').del().catch(() => {});
  await db('users').del().catch(() => {});
});

afterAll(async () => {
  await db.migrate.rollback({}, true);
  await db.destroy();
});

async function createUser() {
  const res = await request(app).post('/api/register').send({
    username: 'author',
    email: 'author@example.com',
    password: 'Password123',
    display_name: 'Author'
  });
  const login = await request(app).post('/api/login').send({ email: 'author@example.com', password: 'Password123' });
  return login.body.token;
}

describe('Posts and replies flow', () => {
  test('Create post, reply, and feed', async () => {
    const token = await createUser();

    const postRes = await request(app).post('/api/posts').set('Authorization', `Bearer ${token}`).send({ content: 'Hello world' });
    expect(postRes.status).toBe(201);
    const postId = postRes.body.id;

    const replyRes = await request(app).post(`/api/posts/${postId}/replies`).set('Authorization', `Bearer ${token}`).send({ content: 'Reply to post' });
    expect(replyRes.status).toBe(201);

    const replyToReply = await request(app).post(`/api/posts/${replyRes.body.id}/replies`).set('Authorization', `Bearer ${token}`).send({ content: 'Invalid reply depth' });
    expect(replyToReply.status).toBe(400);

    const getPost = await request(app).get(`/api/posts/${postId}`);
    expect(getPost.status).toBe(200);
    expect(getPost.body.post.id).toBe(postId);
    expect(getPost.body.replies.length).toBe(1);

    const feed = await request(app).get('/api/feed');
    expect(feed.status).toBe(200);
    expect(feed.body.posts[0].id).toBe(postId);
    expect(feed.body.hasMore).toBe(false);

    const userPosts = await request(app).get('/api/users/author/posts');
    expect(userPosts.status).toBe(200);
    expect(userPosts.body.posts.length).toBe(2);

    const deleteRes = await request(app).delete(`/api/posts/${postId}`).set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);

    const confirmDeleted = await request(app).get(`/api/posts/${postId}`);
    expect(confirmDeleted.status).toBe(404);
  });

  test('like/unlike flow for posts and replies', async () => {
    const token = await createUser();

    const postRes = await request(app)
      .post('/api/posts')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'Post to like' });
    expect(postRes.status).toBe(201);
    const postId = postRes.body.id;

    // can't like own post
    const ownLike = await request(app).post(`/api/posts/${postId}/like`).set('Authorization', `Bearer ${token}`);
    expect(ownLike.status).toBe(403);

    // create second user and like
    await request(app).post('/api/register').send({ username: 'fan', email: 'fan@example.com', password: 'Password123', display_name: 'Fan' });
    const loginFan = await request(app).post('/api/login').send({ email: 'fan@example.com', password: 'Password123' });
    const fanToken = loginFan.body.token;

    const likeRes = await request(app).post(`/api/posts/${postId}/like`).set('Authorization', `Bearer ${fanToken}`);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.likeCount).toBe(1);

    // double-like idempotent
    const likeAgain = await request(app).post(`/api/posts/${postId}/like`).set('Authorization', `Bearer ${fanToken}`);
    expect(likeAgain.status).toBe(200);
    expect(likeAgain.body.likeCount).toBe(1);

    // unlike works
    const unlikeRes = await request(app).post(`/api/posts/${postId}/unlike`).set('Authorization', `Bearer ${fanToken}`);
    expect(unlikeRes.status).toBe(200);
    expect(unlikeRes.body.likeCount).toBe(0);

    // unlike when not liked no error
    const unlikeAgain = await request(app).post(`/api/posts/${postId}/unlike`).set('Authorization', `Bearer ${fanToken}`);
    expect(unlikeAgain.status).toBe(200);
    expect(unlikeAgain.body.likeCount).toBe(0);

    // reply and like reply
    const replyRes = await request(app).post(`/api/posts/${postId}/replies`).set('Authorization', `Bearer ${fanToken}`).send({ content: 'Nice!' });
    expect(replyRes.status).toBe(201);
    const replyId = replyRes.body.id;

    const likeReply = await request(app).post(`/api/posts/${replyId}/like`).set('Authorization', `Bearer ${token}`);
    expect(likeReply.status).toBe(200);
    expect(likeReply.body.likeCount).toBe(1);

    const postDetail = await request(app).get(`/api/posts/${postId}`).set('Authorization', `Bearer ${fanToken}`);
    expect(postDetail.status).toBe(200);
    expect(postDetail.body.post.likeCount).toBe(0);
    expect(postDetail.body.replies[0].likeCount).toBe(1);

    const feed = await request(app).get('/api/feed').set('Authorization', `Bearer ${fanToken}`);
    expect(feed.status).toBe(200);
    expect(feed.body.posts[0].likeCount).toBe(0);
    expect(feed.body.posts[0].likedByCurrentUser).toBe(false);

    // Author can't like their own post, so likedByCurrentUser should be false
    const feedAsTokenizer = await request(app).get('/api/feed').set('Authorization', `Bearer ${token}`);
    expect(feedAsTokenizer.status).toBe(200);
    expect(feedAsTokenizer.body.posts[0].likedByCurrentUser).toBe(false);

    // Re-like as fan to verify likedByCurrentUser = true for fan
    await request(app).post(`/api/posts/${postId}/like`).set('Authorization', `Bearer ${fanToken}`);
    const feedAsFan2 = await request(app).get('/api/feed').set('Authorization', `Bearer ${fanToken}`);
    expect(feedAsFan2.body.posts[0].likedByCurrentUser).toBe(true);

    const userPosts = await request(app).get('/api/users/author/posts');
    expect(userPosts.status).toBe(200);
    // Fan re-liked the post above, so likeCount is 1 for the top-level post
    expect(userPosts.body.posts[0].likeCount).toBe(1);
  });
});
