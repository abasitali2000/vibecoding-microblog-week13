const request = require('supertest');
const app = require('../src/server');
const db = require('../src/db');

const userPayload = {
  username: 'testuser',
  email: 'test@example.com',
  password: 'Password123',
  display_name: 'Test User'
};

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

describe('Auth and Users', () => {
  test('Successful registration', async () => {
    const res = await request(app).post('/api/register').send(userPayload);
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.username).toBe('testuser');
  });

  test('Duplicate username case-insensitive', async () => {
    await request(app).post('/api/register').send(userPayload);
    const res = await request(app).post('/api/register').send({
      username: 'TestUser',
      email: 'new@example.com',
      password: 'Password123',
      display_name: 'Test User 2'
    });
    expect(res.status).toBe(409);
  });

  test('Duplicate email', async () => {
    await request(app).post('/api/register').send(userPayload);
    const res = await request(app).post('/api/register').send({
      username: 'newuser',
      email: 'TEST@EXAMPLE.COM',
      password: 'Password123',
      display_name: 'Another'
    });
    expect(res.status).toBe(409);
  });

  test('Missing/invalid fields', async () => {
    const res1 = await request(app).post('/api/register').send({
      username: '',
      email: 'bademail',
      password: '123',
      display_name: ''
    });
    expect(res1.status).toBe(400);

    const res2 = await request(app).post('/api/register').send({
      username: 'ab',
      email: 'test@example.com',
      password: 'short',
      display_name: 'Name'
    });
    expect(res2.status).toBe(400);
  });

  test('Successful login', async () => {
    await request(app).post('/api/register').send(userPayload);
    const res = await request(app).post('/api/login').send({ email: userPayload.email, password: userPayload.password });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
  });

  test('Login wrong password', async () => {
    await request(app).post('/api/register').send(userPayload);
    const res = await request(app).post('/api/login').send({ email: userPayload.email, password: 'WrongPass123' });
    expect(res.status).toBe(401);
  });

  test('Login non-existent email', async () => {
    const res = await request(app).post('/api/login').send({ email: 'notfound@example.com', password: 'Password123' });
    expect(res.status).toBe(401);
  });

  test('GET /api/me valid token', async () => {
    await request(app).post('/api/register').send(userPayload);
    const login = await request(app).post('/api/login').send({ email: userPayload.email, password: userPayload.password });
    const token = login.body.token;

    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('testuser');
  });

  test('GET /api/me no token returns 401', async () => {
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(401);
  });

  test('GET /api/me garbage token returns 401', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer garbage');
    expect(res.status).toBe(401);
  });

  test('GET /api/users/:username profile', async () => {
    await request(app).post('/api/register').send(userPayload);
    const res = await request(app).get('/api/users/testuser');
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('testuser');
  });

  test('GET /api/users/nonexistent 404', async () => {
    const res = await request(app).get('/api/users/notfound');
    expect(res.status).toBe(404);
  });

  test('PATCH /api/me updates display_name and bio', async () => {
    await request(app).post('/api/register').send(userPayload);
    const login = await request(app).post('/api/login').send({ email: userPayload.email, password: userPayload.password });
    const token = login.body.token;

    const patch = await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ display_name: 'Updated Name', bio: 'Hello world' });

    expect(patch.status).toBe(200);
    expect(patch.body.display_name).toBe('Updated Name');
    expect(patch.body.bio).toBe('Hello world');
  });

  test('PATCH /api/me rejects bio longer than 160', async () => {
    await request(app).post('/api/register').send(userPayload);
    const login = await request(app).post('/api/login').send({ email: userPayload.email, password: userPayload.password });
    const token = login.body.token;

    const longBio = 'a'.repeat(161);
    const res = await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ bio: longBio });

    expect(res.status).toBe(400);
  });
});
