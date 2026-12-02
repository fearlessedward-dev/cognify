// Online Portal & Account client adapter for Cognify.
// Talks to /api/portal/* on Netlify (Netlify Identity + Blobs) or local test emulation in start-cognify.ps1.
window.CognifyPortal = (function () {
  async function requestJson(url, options) {
    const opts = Object.assign(
      {
        credentials: "same-origin",
        cache: "no-store",
        headers: {}
      },
      options || {}
    );
    if (opts.body && typeof opts.body !== "string") {
      opts.headers = Object.assign({ "Content-Type": "application/json" }, opts.headers);
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(url, opts);
    let data = {};
    try {
      data = await res.json();
    } catch (_) {}
    if (!res.ok) {
      const msg = (data && data.error) || ("Request failed (" + res.status + ")");
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    getStatus: async function () {
      try {
        return await requestJson("/api/portal/status");
      } catch (_) {
        return { online: false, mode: "offline" };
      }
    },
    getMe: async function () {
      try {
        return await requestJson("/api/portal/auth/me");
      } catch (_) {
        return { user: null };
      }
    },
    signup: function (email, password, handle) {
      return requestJson("/api/portal/auth/signup", {
        method: "POST",
        body: { email: email, password: password, handle: handle }
      });
    },
    login: function (email, password) {
      return requestJson("/api/portal/auth/login", {
        method: "POST",
        body: { email: email, password: password }
      });
    },
    logout: function () {
      return requestJson("/api/portal/auth/logout", {
        method: "POST",
        body: {}
      });
    },
    listSpaces: function () {
      return requestJson("/api/portal/spaces");
    },
    getSpace: function (spaceId) {
      return requestJson("/api/portal/spaces/" + encodeURIComponent(spaceId));
    },
    publishSpace: function (payload) {
      return requestJson("/api/portal/spaces/publish", {
        method: "POST",
        body: payload
      });
    },
    getSpaceComments: function (spaceId) {
      return requestJson("/api/portal/spaces/" + encodeURIComponent(spaceId) + "/comments");
    },
    addSpaceComment: function (spaceId, text) {
      return requestJson("/api/portal/spaces/" + encodeURIComponent(spaceId) + "/comments", {
        method: "POST",
        body: { text: text }
      });
    },
    deleteSpaceComment: function (spaceId, commentId) {
      return requestJson(
        "/api/portal/spaces/" + encodeURIComponent(spaceId) + "/comments/" + encodeURIComponent(commentId),
        { method: "DELETE" }
      );
    },
    listFeed: function () {
      return requestJson("/api/portal/feed");
    },
    createFeedPost: function (text, tag) {
      return requestJson("/api/portal/feed", {
        method: "POST",
        body: { text: text, tag: tag }
      });
    },
    deleteFeedPost: function (postId) {
      return requestJson("/api/portal/feed/" + encodeURIComponent(postId), { method: "DELETE" });
    },
    addFeedComment: function (postId, text) {
      return requestJson("/api/portal/feed/" + encodeURIComponent(postId) + "/comments", {
        method: "POST",
        body: { text: text }
      });
    },
    deleteFeedComment: function (postId, commentId) {
      return requestJson(
        "/api/portal/feed/" + encodeURIComponent(postId) + "/comments/" + encodeURIComponent(commentId),
        { method: "DELETE" }
      );
    },
    toggleFeedLike: function (postId) {
      return requestJson("/api/portal/feed/" + encodeURIComponent(postId) + "/like", {
        method: "POST",
        body: {}
      });
    }
  };
})();
