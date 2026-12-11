import { profileRequest } from "../lib/profile-access.mjs";
import { getStore, getDeployStore } from "@netlify/blobs";
import { getUser, signup, login, logout, verifyRequestOrigin } from "@netlify/identity";

const STORE_NAME = "cognify-portal";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function safeId(raw) {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
}

function normalizeHandle(rawHandle, fallbackEmail) {
  let clean = String(rawHandle || "").trim().replace(/\s+/g, "");
  if (!clean && fallbackEmail) {
    clean = String(fallbackEmail).split("@")[0] || "creator";
  }
  clean = clean.replace(/^@+/, "").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 24);
  return "@" + (clean || "creator");
}

function sanitizeUser(user) {
  if (!user) return null;
  const meta = user.user_metadata || user.userMetadata || {};
  return {
    id: user.id,
    email: user.email || "",
    handle: normalizeHandle(meta.full_name || meta.handle, user.email)
  };
}

function checkCsrf(req) {
  const result = verifyRequestOrigin(req);
  if (result === false) {
    return json({ error: "Blocked by origin security check." }, 403);
  }
  return null;
}

async function readJsonBody(req, maxBytes = 240000) {
  const text = await req.text();
  if (text.length > maxBytes) {
    throw Object.assign(new Error("Payload too large."), { statusCode: 413 });
  }
  if (!text.trim()) return {};
  return JSON.parse(text);
}

function portalStore() {
  return getStore({ name: STORE_NAME, consistency: "strong" });
}

async function listJsonByPrefix(store, prefix, limit = 100) {
  const listed = await store.list({ prefix });
  const blobs = (listed && listed.blobs) || [];
  const slice = blobs.slice(0, limit);
  const items = await Promise.all(
    slice.map(async (b) => {
      try {
        return await store.get(b.key, { type: "json" });
      } catch {
        return null;
      }
    })
  );
  return items.filter(Boolean);
}

async function requireAuthenticatedUser() {
  const user = await getUser();
  if (!user) {
    throw Object.assign(new Error("Please sign in to your account first."), { statusCode: 401 });
  }
  return sanitizeUser(user);
}

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/portal/, "") || "/";
  const method = req.method.toUpperCase();

  try {
    // Public status probe
    if (method === "GET" && path === "/status") {
      return json({ online: true, mode: "netlify" });
    }

    // Current session user
    if (method === "GET" && path === "/auth/me") {
      const user = await getUser();
      return json({ user: sanitizeUser(user) });
    }

    // Auth mutations (CSRF checked)
    if (method === "POST" && path === "/auth/signup") {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;

      const body = await readJsonBody(req, 16000);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const handle = normalizeHandle(body.handle, email);

      if (!email || !email.includes("@")) {
        return json({ error: "Please enter a valid email address." }, 400);
      }
      if (password.length < 8) {
        return json({ error: "Password must be at least 8 characters." }, 400);
      }

      const created = await signup(email, password, { full_name: handle });
      try {
        const loggedIn = await login(email, password);
        const finalUser = sanitizeUser(loggedIn || (await getUser()) || created);
        return json({ ok: true, needsConfirmation: false, user: finalUser }, 201);
      } catch {
        return json({
          ok: true,
          needsConfirmation: true,
          message: "Account created! Please check your email to confirm, then log in.",
          user: null
        }, 201);
      }
    }

    if (method === "POST" && path === "/auth/login") {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;

      const body = await readJsonBody(req, 16000);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!email || !password) {
        return json({ error: "Email and password are required." }, 400);
      }

      const loggedIn = await login(email, password);
      const resolved = sanitizeUser(loggedIn || (await getUser()));
      return json({ ok: true, user: resolved });
    }

    if (method === "POST" && path === "/auth/logout") {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      await logout();
      return json({ ok: true });
    }

    const profileMatch = path.match(/^\/profiles\/([a-zA-Z0-9_-]{1,96})$/);
    if (profileMatch) {
      const target = profileMatch[1];
      if (method !== "GET") {
        const blocked = checkCsrf(req);
        if (blocked) return blocked;
      }
      const user = target === "mine" ? await requireAuthenticatedUser() : null;
      const store = getDeployStore({ name: "cognify-profiles", consistency: "strong" });
      const {body,status} = await profileRequest({
        method,target,user,store,read:()=>readJsonBody(req,48000)
      });
      return json(body,status);
    }

    const store = portalStore();

    // Online Spaces directory & fetching
    if (method === "GET" && path === "/spaces") {
      const spaces = await listJsonByPrefix(store, "spaces/", 80);
      spaces.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      return json({ spaces });
    }

    const singleSpaceMatch = path.match(/^\/spaces\/([^/]+)$/);
    if (method === "GET" && singleSpaceMatch) {
      const sid = safeId(decodeURIComponent(singleSpaceMatch[1]));
      const space = await store.get(`spaces/${sid}`, { type: "json" });
      if (!space) return json({ error: "Space not found." }, 404);
      return json({ space });
    }

    // Publish authenticated user's own Space (isolated by user.id)
    if (method === "POST" && path === "/spaces/publish") {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      const user = await requireAuthenticatedUser();
      const body = await readJsonBody(req, 240000);

      const spaceId = `space-${safeId(user.id)}`;
      const objects = Array.isArray(body.objects) ? body.objects.slice(0, 120) : [];
      const doc = {
        id: spaceId,
        ownerId: user.id,
        owner: user.handle,
        title: String(body.title || `${user.handle}'s Space`).trim().slice(0, 60),
        description: String(body.description || "Creator Space published on Cognify.").trim().slice(0, 220),
        graphicStyle: String(body.graphicStyle || "voxel").slice(0, 24),
        atmosphere: String(body.atmosphere || "daylight").slice(0, 24),
        floorTint: body.floorTint ? String(body.floorTint).slice(0, 16) : null,
        avatar: body.avatar && typeof body.avatar === "object" ? body.avatar : null,
        objects,
        updatedAt: new Date().toISOString()
      };

      await store.setJSON(`spaces/${spaceId}`, doc);
      return json({ ok: true, space: doc });
    }

    // Guestbook / Space Comments
    const spaceCommentsMatch = path.match(/^\/spaces\/([^/]+)\/comments$/);
    if (spaceCommentsMatch) {
      const sid = safeId(decodeURIComponent(spaceCommentsMatch[1]));
      if (method === "GET") {
        const comments = await listJsonByPrefix(store, `comments/${sid}/`, 120);
        comments.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
        return json({ comments });
      }
      if (method === "POST") {
        const blocked = checkCsrf(req);
        if (blocked) return blocked;
        const user = await requireAuthenticatedUser();
        const body = await readJsonBody(req, 8000);
        const text = String(body.text || "").trim().slice(0, 400);
        if (!text) return json({ error: "Please write a comment before posting." }, 400);

        const commentId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const comment = {
          id: commentId,
          spaceId: sid,
          authorId: user.id,
          author: user.handle,
          text,
          createdAt: new Date().toISOString()
        };
        await store.setJSON(`comments/${sid}/${commentId}`, comment);
        return json({ ok: true, comment }, 201);
      }
    }

    const deleteSpaceCommentMatch = path.match(/^\/spaces\/([^/]+)\/comments\/([^/]+)$/);
    if (method === "DELETE" && deleteSpaceCommentMatch) {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      const user = await requireAuthenticatedUser();
      const sid = safeId(decodeURIComponent(deleteSpaceCommentMatch[1]));
      const cid = safeId(decodeURIComponent(deleteSpaceCommentMatch[2]));
      const key = `comments/${sid}/${cid}`;
      const existing = await store.get(key, { type: "json" });
      if (!existing) return json({ error: "Comment not found." }, 404);
      if (existing.authorId !== user.id) {
        return json({ error: "You can only delete your own comments." }, 403);
      }
      await store.delete(key);
      return json({ ok: true });
    }

    // Online Feed Posts + Per-Post Comments & Likes (isolated keys avoid concurrency races)
    if (method === "GET" && path === "/feed") {
      const [rawPosts, rawComments, rawLikes] = await Promise.all([
        listJsonByPrefix(store, "feed/", 50),
        listJsonByPrefix(store, "feed-comments/", 250),
        listJsonByPrefix(store, "feed-likes/", 400)
      ]);
      const commentsByPost = {};
      rawComments.forEach((c) => {
        if (!commentsByPost[c.postId]) commentsByPost[c.postId] = [];
        commentsByPost[c.postId].push(c);
      });
      const likesByPost = {};
      rawLikes.forEach((lk) => {
        if (!likesByPost[lk.postId]) likesByPost[lk.postId] = [];
        likesByPost[lk.postId].push(lk.userId);
      });

      const posts = rawPosts
        .map((p) => {
          const postComments = (commentsByPost[p.id] || []).slice();
          postComments.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
          return {
            ...p,
            likes: (likesByPost[p.id] || []).length,
            likedByIds: likesByPost[p.id] || [],
            comments: postComments
          };
        })
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

      return json({ posts });
    }

    if (method === "POST" && path === "/feed") {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      const user = await requireAuthenticatedUser();
      const body = await readJsonBody(req, 10000);
      const text = String(body.text || "").trim().slice(0, 500);
      const tag = String(body.tag || "showcase").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "showcase";
      if (!text) return json({ error: "Post text cannot be empty." }, 400);

      const postId = `post-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const post = {
        id: postId,
        authorId: user.id,
        author: user.handle,
        tag,
        text,
        spaceId: `space-${safeId(user.id)}`,
        createdAt: new Date().toISOString()
      };
      await store.setJSON(`feed/${postId}`, post);
      return json({ ok: true, post: { ...post, likes: 0, likedByIds: [], comments: [] } }, 201);
    }

    const feedDeleteMatch = path.match(/^\/feed\/([^/]+)$/);
    if (method === "DELETE" && feedDeleteMatch) {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      const user = await requireAuthenticatedUser();
      const pid = safeId(decodeURIComponent(feedDeleteMatch[1]));
      const existing = await store.get(`feed/${pid}`, { type: "json" });
      if (!existing) return json({ error: "Post not found." }, 404);
      if (existing.authorId !== user.id) {
        return json({ error: "You can only delete your own posts." }, 403);
      }
      await store.delete(`feed/${pid}`);
      return json({ ok: true });
    }

    const feedCommentsMatch = path.match(/^\/feed\/([^/]+)\/comments$/);
    if (method === "POST" && feedCommentsMatch) {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      const user = await requireAuthenticatedUser();
      const pid = safeId(decodeURIComponent(feedCommentsMatch[1]));
      const postExists = await store.get(`feed/${pid}`, { type: "json" });
      if (!postExists) return json({ error: "Post not found." }, 404);

      const body = await readJsonBody(req, 8000);
      const text = String(body.text || "").trim().slice(0, 320);
      if (!text) return json({ error: "Comment cannot be empty." }, 400);

      const cid = `fc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const comment = {
        id: cid,
        postId: pid,
        authorId: user.id,
        author: user.handle,
        text,
        createdAt: new Date().toISOString()
      };
      await store.setJSON(`feed-comments/${pid}_${cid}`, comment);
      return json({ ok: true, comment }, 201);
    }

    const feedCommentDeleteMatch = path.match(/^\/feed\/([^/]+)\/comments\/([^/]+)$/);
    if (method === "DELETE" && feedCommentDeleteMatch) {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      const user = await requireAuthenticatedUser();
      const pid = safeId(decodeURIComponent(feedCommentDeleteMatch[1]));
      const cid = safeId(decodeURIComponent(feedCommentDeleteMatch[2]));
      const key = `feed-comments/${pid}_${cid}`;
      const existing = await store.get(key, { type: "json" });
      if (!existing) return json({ error: "Comment not found." }, 404);
      if (existing.authorId !== user.id) {
        return json({ error: "You can only delete your own comments." }, 403);
      }
      await store.delete(key);
      return json({ ok: true });
    }

    const feedLikeMatch = path.match(/^\/feed\/([^/]+)\/like$/);
    if (method === "POST" && feedLikeMatch) {
      const blocked = checkCsrf(req);
      if (blocked) return blocked;
      const user = await requireAuthenticatedUser();
      const pid = safeId(decodeURIComponent(feedLikeMatch[1]));
      const key = `feed-likes/${pid}_${safeId(user.id)}`;
      const existing = await store.get(key, { type: "json" });
      if (existing) {
        await store.delete(key);
        return json({ ok: true, liked: false });
      }
      await store.setJSON(key, { postId: pid, userId: user.id });
      return json({ ok: true, liked: true });
    }

    return json({ error: "Not found." }, 404);
  } catch (err) {
    const status = err && Number(err.statusCode) ? Number(err.statusCode) : 400;
    const message = (err && err.message) || "Request failed.";
    return json({ error: message }, status);
  }
};

export const config = {
  path: "/api/portal/*"
};
