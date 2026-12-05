/* GitHub API: репозиторий приложения, файлы одним коммитом, секреты для подписи, ход сборки и готовые файлы.
   Токен живёт только в этом браузере и уходит только на api.github.com. */
(function (root) {
  'use strict';
  const API = root.APPONIK_GITHUB_API || 'https://api.github.com'; // подмена только для тестов

  class GitHubError extends Error {
    constructor(message, status) { super(message); this.status = status; }
  }

  function client(token) {
    async function call(path, opts) {
      opts = opts || {};
      const res = await fetch(API + path, {
        method: opts.method || 'GET',
        headers: Object.assign({
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
          'X-GitHub-Api-Version': '2022-11-28',
        }, opts.body ? { 'Content-Type': 'application/json' } : {}),
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        cache: 'no-store',
      });
      if (res.status === 204) return null;
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = { message: text }; }
      if (!res.ok) {
        if (opts.allow && opts.allow.includes(res.status)) return null;
        throw new GitHubError(explain(res.status, data, path), res.status);
      }
      return data;
    }
    return call;
  }

  function explain(status, data, path) {
    const msg = (data && data.message) || '';
    if (status === 401) return 'GitHub не принял токен. Проверьте, что он скопирован целиком и не истёк.';
    if (status === 403 && /rate limit/i.test(msg)) return 'GitHub временно ограничил запросы. Подождите несколько минут.';
    if (status === 403 || (status === 404 && /\/(secrets|user\/repos)/.test(path))) {
      return 'У токена не хватает прав. Для классического токена отметьте repo и workflow.';
    }
    if (status === 422 && /name already exists/i.test(JSON.stringify(data))) return 'Репозиторий с таким именем уже есть.';
    if (status === 422 && /workflow/i.test(msg)) return 'Токену нужно право workflow, чтобы записать файл сборки.';
    return 'GitHub ответил ' + status + (msg ? ': ' + msg : '');
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function toBase64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const fromBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  async function pool(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0;
    async function worker() {
      while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
  }

  function create(token) {
    const call = client(token);

    async function user() {
      const res = await fetch(API + '/user', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (!res.ok) throw new GitHubError(explain(res.status, await res.json().catch(() => null), '/user'), res.status);
      const scopes = (res.headers.get('x-oauth-scopes') || '').split(',').map((s) => s.trim()).filter(Boolean);
      const me = await res.json();
      return { login: me.login, name: me.name, avatar: me.avatar_url, scopes, classic: res.headers.has('x-oauth-scopes') };
    }

    const repo = (full) => call('/repos/' + full, { allow: [404] });

    async function ensureRepo(owner, name, opts) {
      const full = owner + '/' + name;
      let r = await repo(full);
      if (!r) {
        r = await call('/user/repos', { method: 'POST', body: {
          name, private: !!opts.private, auto_init: true, description: opts.description || '', has_wiki: false, has_projects: false,
          homepage: opts.homepage || undefined,
        } });
        // Пустой репозиторий появляется не сразу: ждём первую ветку.
        for (let i = 0; i < 20; i++) {
          const ref = await call('/repos/' + full + '/git/ref/heads/' + r.default_branch, { allow: [404, 409] });
          if (ref) break;
          await wait(1000);
        }
        r.created = true;
      }
      return r;
    }

    async function secretNames(full) {
      const data = await call('/repos/' + full + '/actions/secrets?per_page=100', { allow: [404] });
      return data ? data.secrets.map((s) => s.name) : [];
    }

    async function setSecret(full, name, value) {
      const key = await call('/repos/' + full + '/actions/secrets/public-key');
      const sealed = root.SealedBox.seal(new TextEncoder().encode(value), fromBase64(key.key), root.nacl);
      await call('/repos/' + full + '/actions/secrets/' + name, { method: 'PUT', body: { encrypted_value: toBase64(sealed), key_id: key.key_id } });
    }

    /** files: [{ path, data: string | Uint8Array, binary, mode }]. Один коммит поверх текущей ветки. */
    async function commit(full, branch, files, message, progress) {
      const ref = await call('/repos/' + full + '/git/ref/heads/' + branch);
      const base = await call('/repos/' + full + '/git/commits/' + ref.object.sha);
      let done = 0;
      const tree = await pool(files, 4, async (f) => {
        const body = typeof f.data === 'string'
          ? { content: f.data, encoding: 'utf-8' }
          : { content: toBase64(f.data), encoding: 'base64' };
        const blob = await call('/repos/' + full + '/git/blobs', { method: 'POST', body });
        if (progress) progress(++done, files.length);
        return { path: f.path, mode: f.mode || '100644', type: 'blob', sha: blob.sha };
      });
      const t = await call('/repos/' + full + '/git/trees', { method: 'POST', body: { base_tree: base.tree.sha, tree } });
      if (t.sha === base.tree.sha) return { sha: ref.object.sha, unchanged: true };
      const c = await call('/repos/' + full + '/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [ref.object.sha] } });
      await call('/repos/' + full + '/git/refs/heads/' + branch, { method: 'PATCH', body: { sha: c.sha } });
      return { sha: c.sha };
    }

    async function fileText(full, path) {
      const f = await call('/repos/' + full + '/contents/' + path, { allow: [404] });
      return f && f.content ? new TextDecoder().decode(fromBase64(f.content.replace(/\n/g, ''))) : null;
    }

    async function runFor(full, sha) {
      const data = await call('/repos/' + full + '/actions/runs?head_sha=' + sha + '&per_page=5');
      return data.workflow_runs[0] || null;
    }

    async function lastRun(full, since) {
      const data = await call('/repos/' + full + '/actions/runs?per_page=5');
      return data.workflow_runs.find((r) => Date.parse(r.created_at) >= since - 60000) || null;
    }

    async function jobs(full, runId) {
      const data = await call('/repos/' + full + '/actions/runs/' + runId + '/jobs?per_page=50');
      return data.jobs;
    }

    const release = (full, tag) => call('/repos/' + full + '/releases/tags/' + encodeURIComponent(tag), { allow: [404] });
    const latest = (full) => call('/repos/' + full + '/releases/latest', { allow: [404] });
    const rerun = (full, runId) => call('/repos/' + full + '/actions/runs/' + runId + '/rerun-failed-jobs', { method: 'POST' });
    const dispatch = (full, branch) => call('/repos/' + full + '/actions/workflows/build.yml/dispatches', { method: 'POST', body: { ref: branch } });

    return { user, repo, ensureRepo, secretNames, setSecret, commit, fileText, runFor, lastRun, jobs, release, latest, rerun, dispatch };
  }

  root.GitHub = { create, GitHubError, toBase64 };
})(typeof self !== 'undefined' ? self : globalThis);
