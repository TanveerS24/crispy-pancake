const fs = require('fs');
const path = require('path');

/**
 * Compare a git tag (with or without leading 'v') against package.json version.
 * @param {string} rawTag
 * @param {string} pkgVersion
 * @returns {{ ok: boolean, tagVersion: string, pkgVersion: string }}
 */
function checkTagMatchesPackageVersion(rawTag, pkgVersion) {
  const cleanedTag = typeof rawTag === 'string' ? rawTag.trim().replace(/^refs\/tags\//, '').replace(/^v/i, '') : '';
  const cleanedPkg = typeof pkgVersion === 'string' ? pkgVersion.trim() : '';
  return {
    ok: Boolean(cleanedTag) && cleanedTag === cleanedPkg,
    tagVersion: cleanedTag,
    pkgVersion: cleanedPkg,
  };
}

if (require.main === module) {
  const rawTag = process.argv[2] || process.env.GITHUB_REF_NAME || '';
  const pkgPath = path.join(__dirname, '..', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const result = checkTagMatchesPackageVersion(rawTag, pkg.version);

  if (!result.ok) {
    console.error(
      `Version mismatch: tag "${rawTag}" (${result.tagVersion}) does not match package.json version "${result.pkgVersion}".`
    );
    process.exit(1);
  }

  console.log(`Version check passed: ${result.pkgVersion}`);
}

module.exports = {
  checkTagMatchesPackageVersion,
};
