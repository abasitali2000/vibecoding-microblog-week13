import { useEffect, useMemo, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';

const API = {
  request: async (path, { method = 'GET', body, token } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (err) { data = text; }
    if (!res.ok) {
      const message = data?.message || res.statusText || 'Error';
      throw new Error(message);
    }
    return data;
  },
};

function useAuth() {
  const [token, setToken] = useState(localStorage.getItem('microblog_token'));

  useEffect(() => {
    if (token) {
      localStorage.setItem('microblog_token', token);
    } else {
      localStorage.removeItem('microblog_token');
    }
  }, [token]);

  const headers = useMemo(() => ({ token }), [token]);

  const login = (newToken) => setToken(newToken);
  const logout = () => setToken(null);

  return { token, headers, login, logout, isLoggedIn: !!token };
}

function Navbar({ auth, user }) {
  return (
    <nav className="navbar">
      <div>
        <Link to="/">Microblog</Link>
        {auth.isLoggedIn && <Link to="/me">Profile</Link>}
      </div>
      <div>
        {auth.isLoggedIn ? (
          <button className="btn btn-light" onClick={auth.logout}>Logout</button>
        ) : (
          <>
            <Link to="/login">Login</Link>
            <Link to="/register">Register</Link>
          </>
        )}
      </div>
    </nav>
  );
}

function Register({ auth }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', email: '', password: '', display_name: '', bio: '' });
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await API.request('/api/register', { method: 'POST', body: form });
      navigate('/login');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="container">
      <h2>Register</h2>
      <form className="card" onSubmit={submit}>
        {['username', 'email', 'display_name', 'bio', 'password'].map((key) => (
          <div key={key} style={{ marginBottom: '0.75rem' }}>
            <label>{key.replace('_', ' ')}</label>
            <input
              className="input"
              type={key === 'password' ? 'password' : 'text'}
              value={form[key]}
              onChange={(e) => setForm((s) => ({ ...s, [key]: e.target.value }))}
              required={key !== 'bio'}
            />
          </div>
        ))}
        <button className="btn btn-primary">Register</button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}

function Login({ auth }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const data = await API.request('/api/login', { method: 'POST', body: form });
      auth.login(data.token);
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="container">
      <h2>Login</h2>
      <form className="card" onSubmit={submit}>
        <div style={{ marginBottom: '0.75rem' }}>
          <label>Email</label>
          <input className="input" type="email" value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} required />
        </div>
        <div style={{ marginBottom: '0.75rem' }}>
          <label>Password</label>
          <input className="input" type="password" value={form.password} onChange={(e) => setForm((s) => ({ ...s, password: e.target.value }))} required />
        </div>
        <button className="btn btn-primary">Login</button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}

function PostCard({ post, onLike, onUnlike, onOpen }) {
  const isLiked = post.likedByCurrentUser;
  return (
    <div className="card">
      <h4 style={{ margin: 0, marginBottom: '0.5rem' }}>{post.content}</h4>
      <p className="text-sm">
        By <Link to={`/users/${post.author_username}`}>{post.author_username || 'Unknown'}</Link>
        {post.author_display_name ? ` (${post.author_display_name})` : ''} • {new Date(post.created_at).toLocaleString()}
      </p>
      <p className="text-sm">{post.likeCount} likes • {post.replyCount || 0} replies</p>
      <button className="btn btn-light" onClick={onOpen}>View</button>
      {onLike && <button className="btn btn-primary" onClick={() => (isLiked ? onUnlike(post.id) : onLike(post.id))}>{isLiked ? 'Unlike' : 'Like'}</button>}
    </div>
  );
}

function Home({ auth }) {
  const navigate = useNavigate();
  const [posts, setPosts] = useState([]);
  const [limit, setLimit] = useState(20);
  const [cursor, setCursor] = useState(null);
  const [newContent, setNewContent] = useState('');
  const [error, setError] = useState('');

  const load = async (nextCursor) => {
    setError('');
    const query = new URLSearchParams();
    query.set('limit', limit);
    if (nextCursor) query.set('cursor', nextCursor);
    const data = await API.request(`/api/feed?${query.toString()}`, { token: auth.token });
    setPosts((prev) => (nextCursor ? [...prev, ...data.posts] : data.posts));
    setCursor(data.nextCursor || null);
  };

  useEffect(() => {
    load(null);
  }, [auth.token]);

  const createPost = async (e) => {
    e.preventDefault();
    if (!newContent.trim()) return setError('Post cannot be empty');
    setError('');
    await API.request('/api/posts', { method: 'POST', body: { content: newContent.trim() }, token: auth.token });
    setNewContent('');
    load(null);
  };

  const likePost = async (id) => {
    await API.request(`/api/posts/${id}/like`, { method: 'POST', token: auth.token });
    load(null);
  };

  const unlikePost = async (id) => {
    await API.request(`/api/posts/${id}/unlike`, { method: 'POST', token: auth.token });
    load(null);
  };

  return (
    <div className="container">
      <div className="card">
        <h3>Create post</h3>
        <form onSubmit={createPost}>
          <textarea className="input" style={{ height: '90px' }} value={newContent} onChange={(e) => setNewContent(e.target.value)} />
          <div style={{ marginTop: '0.5rem' }}>
            <button className="btn btn-primary" disabled={!auth.isLoggedIn}>Post</button>
            {!auth.isLoggedIn && <span className="text-sm" style={{ marginLeft: '0.6rem' }}>Log in to post</span>}
          </div>
          {error && <p className="error">{error}</p>}
        </form>
      </div>

      <h3>Global Feed</h3>
      {posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          onOpen={() => navigate(`/posts/${post.id}`)}
          onLike={auth.isLoggedIn ? likePost : null}
          onUnlike={auth.isLoggedIn ? unlikePost : null}
        />
      ))}
      {cursor && <button className="btn btn-light" onClick={() => load(cursor)}>Load more</button>}
    </div>
  );
}

function PostDetail({ auth }) {
  const { postId } = useParams();
  const [post, setPost] = useState(null);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');

  const fetchPost = async () => {
    const data = await API.request(`/api/posts/${postId}`, { token: auth.token });
    setPost(data);
  };

  useEffect(() => { fetchPost(); }, [postId, auth.token]);

  const postReply = async (e) => {
    e.preventDefault();
    if (!reply.trim()) return setError('Reply cannot be empty');
    setError('');
    await API.request(`/api/posts/${postId}/replies`, { method: 'POST', body: { content: reply.trim() }, token: auth.token });
    setReply('');
    fetchPost();
  };

  if (!post) return <div className="container">Loading...</div>;

  return (
    <div className="container">
      <div className="card">
        <h3>Post detail</h3>
        <p>{post.post.content}</p>
        <p className="text-sm">Likes: {post.post.likeCount} • Replies: {post.replies.length}</p>
      </div>
      {auth.isLoggedIn && (
        <form className="card" onSubmit={postReply}>
          <h4>Reply</h4>
          <textarea className="input" style={{ height: '80px' }} value={reply} onChange={(e) => setReply(e.target.value)} />
          <button className="btn btn-primary">Send reply</button>
          {error && <p className="error">{error}</p>}
        </form>
      )}
      <h4>Replies</h4>
      {post.replies.map((replyPost) => (
        <div key={replyPost.id} className="card">
          <p>{replyPost.content}</p>
          <p className="text-sm">Likes: {replyPost.likeCount}</p>
        </div>
      ))}
    </div>
  );
}

function UserProfile({ auth }) {
  const navigate = useNavigate();
  const { username } = useParams();
  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);

  const load = async () => {
    const p = await API.request(`/api/users/${username}`);
    const posts = await API.request(`/api/users/${username}/posts`, { token: auth.token });
    setProfile(p);
    setPosts(posts.posts || []);
  };

  useEffect(() => { load(); }, [username, auth.token]);

  if (!profile) return <div className="container">Loading...</div>;

  return (
    <div className="container">
      <div className="card">
        <h3>{profile.display_name || profile.username}</h3>
        <p className="text-sm">@{profile.username}</p>
        <p>{profile.bio}</p>
      </div>
      <h4>Posts</h4>
      {posts.map((post) => <PostCard key={post.id} post={post} onOpen={() => navigate(`/posts/${post.id}`)} />)}
    </div>
  );
}

function Me({ auth }) {
  const [profile, setProfile] = useState(null);
  const [display_name, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!auth.isLoggedIn) return;
    API.request('/api/me', { token: auth.token }).then((p) => {
      setProfile(p);
      setDisplayName(p.display_name || '');
      setBio(p.bio || '');
    });
  }, [auth.token]);

  if (!auth.isLoggedIn) return <div className="container"><p>Please login.</p></div>;
  if (!profile) return <div className="container"><p>Loading profile...</p></div>;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await API.request('/api/me', { method: 'PATCH', body: { display_name, bio }, token: auth.token });
      setProfile((p) => ({ ...p, display_name, bio }));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="container">
      <h3>My Profile</h3>
      <div className="card">
        <p>Username: {profile.username}</p>
        <p>Email: {profile.email}</p>
        <form onSubmit={submit}>
          <div style={{ marginBottom: '0.75rem' }}>
            <label>Display name</label>
            <input className="input" value={display_name} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div style={{ marginBottom: '0.75rem' }}>
            <label>Bio</label>
            <textarea className="input" rows="3" value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>
          <button className="btn btn-primary">Save</button>
          {error && <p className="error">{error}</p>}
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const auth = useAuth();

  return (
    <div>
      <Navbar auth={auth} />
      <Routes>
        <Route path="/" element={<Home auth={auth} />} />
        <Route path="/login" element={<Login auth={auth} />} />
        <Route path="/register" element={<Register auth={auth} />} />
        <Route path="/posts/:postId" element={<PostDetail auth={auth} />} />
        <Route path="/users/:username" element={<UserProfile auth={auth} />} />
        <Route path="/me" element={<Me auth={auth} />} />
      </Routes>
    </div>
  );
}
