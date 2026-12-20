const fs = require('fs');
const path = require('path');

const ALLOWED_KINDS = new Set(['source', 'releases', 'issues']);

/**
 * Parse owner and repo from a GitHub repository URL in package.json.
 * @param {string} repoUrl
 * @returns {{ owner: string, repo: string }}
 */
function parseGitHubRepoUrl(repoUrl) {
  if (typeof repoUrl !== 'string' || !repoUrl.trim()) {
    throw new Error('Missing repository URL in package.json');
  }
  const normalized = repoUrl.trim().replace(/^git\+/, '').replace(/\.git$/i, '');
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Invalid repository URL in package.json');
  }

  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
    throw new Error('Repository URL must be an https://github.com/OWNER/REPO URL');
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) {
    throw new Error('Repository URL must include owner and repo');
  }

  return { owner: parts[0], repo: parts[1] };
}

/**
 * Read owner/repo from package.json as the single source of truth.
 * @param {string} [pkgPath]
 */
function getRepoInfoFromPackage(pkgPath = path.join(__dirname, '..', '..', 'package.json')) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const rawUrl = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  return parseGitHubRepoUrl(rawUrl);
}

/**
 * Build an allowlisted GitHub URL for kind ('source' | 'releases' | 'issues').
 * @param {'source' | 'releases' | 'issues'} kind
 * @param {{ owner: string, repo: string }} repoInfo
 * @returns {string | null}
 */
function buildProjectUrl(kind, repoInfo) {
  if (!ALLOWED_KINDS.has(kind)) return null;
  if (!repoInfo || !repoInfo.owner || !repoInfo.repo) return null;

  const base = `https://github.com/${repoInfo.owner}/${repoInfo.repo}`;
  if (kind === 'source') return validateProjectUrl(base, repoInfo);
  if (kind === 'releases') return validateProjectUrl(`${base}/releases`, repoInfo);
  if (kind === 'issues') return validateProjectUrl(`${base}/issues`, repoInfo);
  return null;
}

/**
 * Strictly validate that a URL is https, host is exactly github.com,
 * and path starts with /owner/repo.
 * @param {unknown} rawUrl
 * @param {{ owner: string, repo: string }} repoInfo
 * @returns {string | null}
 */
function validateProjectUrl(rawUrl, repoInfo) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.hostname.toLowerCase() !== 'github.com') return null;
  if (parsed.username || parsed.password || parsed.port) return null;

  const prefix = `/${repoInfo.owner}/${repoInfo.repo}`.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) {
    return null;
  }

  return parsed.toString();
}

module.exports = {
  ALLOWED_KINDS,
  parseGitHubRepoUrl,
  getRepoInfoFromPackage,
  buildProjectUrl,
  validateProjectUrl,
};
