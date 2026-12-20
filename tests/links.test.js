const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseGitHubRepoUrl,
  buildProjectUrl,
  validateProjectUrl,
} = require('../src/main/projectLinks');

const REPO = { owner: 'OWNER', repo: 'REPO' };

test('parseGitHubRepoUrl parses https and git+https URLs', () => {
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/OWNER/REPO.git'), REPO);
  assert.deepEqual(parseGitHubRepoUrl('git+https://github.com/OWNER/REPO.git'), REPO);
  assert.throws(() => parseGitHubRepoUrl('http://github.com/OWNER/REPO'));
});

test('buildProjectUrl accepts only source, releases, issues', () => {
  assert.equal(buildProjectUrl('source', REPO), 'https://github.com/OWNER/REPO');
  assert.equal(buildProjectUrl('releases', REPO), 'https://github.com/OWNER/REPO/releases');
  assert.equal(buildProjectUrl('issues', REPO), 'https://github.com/OWNER/REPO/issues');
  assert.equal(buildProjectUrl('other', REPO), null);
  assert.equal(buildProjectUrl('__proto__', REPO), null);
});

test('validateProjectUrl rejects unsafe schemes, wrong hosts, lookalikes, and wrong repos', () => {
  assert.equal(validateProjectUrl('https://github.com/OWNER/REPO', REPO), 'https://github.com/OWNER/REPO');
  assert.equal(validateProjectUrl('http://github.com/OWNER/REPO', REPO), null);
  assert.equal(validateProjectUrl('javascript:alert(1)', REPO), null);
  assert.equal(validateProjectUrl('https://github.com.evil.com/OWNER/REPO', REPO), null);
  assert.equal(validateProjectUrl('https://evil.com/OWNER/REPO', REPO), null);
  assert.equal(validateProjectUrl('https://github.com/OTHER/REPO', REPO), null);
  assert.equal(validateProjectUrl('https://github.com/OWNER/REPO2', REPO), null);
});
