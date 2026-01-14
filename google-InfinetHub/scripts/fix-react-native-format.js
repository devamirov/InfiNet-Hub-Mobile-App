#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const os = require('os');

// Function to patch a single file
function patchFile(filePath) {
  if (!fs.existsSync(filePath)) {
    console.log(`⚠️  File does not exist: ${filePath}`);
    return false;
  }

  let content = fs.readFileSync(filePath, 'utf8');
  let modified = false;
  
  // Check if file is already patched (contains ostringstream for this specific case)
  if (content.includes('std::ostringstream ss') && content.includes('ss << dimension.value << "%"')) {
    console.log(`✅ File already patched: ${filePath}`);
    return true;
  }

  // Add sstream include if missing
  if (!content.includes('#include <sstream>')) {
    content = content.replace(
      '#include <array>',
      '#include <array>\n#include <sstream>'
    );
    modified = true;
  }

  // Replace std::format with ostringstream (handle various formatting cases)
  // ULTRA-AGGRESSIVE: Catch ANY std::format usage in this file
  if (content.includes('std::format')) {
    const originalContent = content;
    
    // ULTIMATE CATCH-ALL: Match ANY std::format call that includes dimension.value and %
    // This will catch: std::format("{}%", dimension.value) in ANY context
    const ultimatePattern = /(case\s+YGUnitPercent\s*:\s*)(return\s+)?std::format\s*\([^)]*dimension\.value[^)]*\)\s*;/g;
    if (content.match(ultimatePattern)) {
      content = content.replace(
        ultimatePattern,
        (match, casePrefix, returnPrefix) => {
          // For case statements, don't include "return" - just use the case prefix with {
          return `${casePrefix}{
      std::ostringstream ss;
      ss << dimension.value << "%";
      return ss.str();
    }`;
        }
      );
      modified = true;
      console.log(`   Ultimate pattern matched and replaced std::format`);
    }
    
    // Pattern 1: case YGUnitPercent: return std::format("{}%", dimension.value);
    const formatPattern1 = /(case\s+YGUnitPercent\s*:\s*)return\s+std::format\s*\(\s*"[{}]%"\s*,\s*dimension\.value\s*\)\s*;/g;
    if (content.match(formatPattern1)) {
      content = content.replace(
        formatPattern1,
        `$1{
      std::ostringstream ss;
      ss << dimension.value << "%";
      return ss.str();
    }`
      );
      modified = true;
      console.log(`   Pattern 1 matched: replaced std::format`);
    }
    
    // Pattern 2: Just the return statement
    const formatPattern2 = /return\s+std::format\s*\(\s*"[{}]%"\s*,\s*dimension\.value\s*\)\s*;/g;
    if (content.match(formatPattern2)) {
      content = content.replace(
        formatPattern2,
        `{
      std::ostringstream ss;
      ss << dimension.value << "%";
      return ss.str();
    }`
      );
      modified = true;
      console.log(`   Pattern 2 matched: replaced std::format`);
    }
    
    // Pattern 3: Any std::format with dimension.value (most aggressive)
    const formatPattern3 = /std::format\s*\([^)]*dimension\.value[^)]*\)/g;
    if (content.match(formatPattern3)) {
      content = content.replace(
        formatPattern3,
        (match) => {
          // Extract just the value part and reconstruct
          return `(std::ostringstream() << dimension.value << "%").str()`;
        }
      );
      // Actually, let's do it properly - find the line and replace the whole statement
      const lines = content.split('\n');
      const newLines = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes('std::format') && line.includes('dimension.value')) {
          // Check if it's a return statement
          if (line.trim().startsWith('return')) {
            newLines.push('      {');
            newLines.push('        std::ostringstream ss;');
            newLines.push('        ss << dimension.value << "%";');
            newLines.push('        return ss.str();');
            newLines.push('      }');
          } else if (line.includes('case YGUnitPercent')) {
            // It's part of a case statement
            newLines.push(line.replace(/return\s+std::format[^;]+;/, `{
        std::ostringstream ss;
        ss << dimension.value << "%";
        return ss.str();
      }`));
          } else {
            newLines.push(line);
          }
        } else {
          newLines.push(line);
        }
      }
      content = newLines.join('\n');
      modified = true;
      console.log(`   Pattern 3 matched: replaced std::format via line-by-line`);
    }
    
    // Final verification - if still contains std::format, try one more time with line-by-line
    if (content.includes('std::format') && content.includes('dimension.value')) {
      console.log(`⚠️  CRITICAL: File still contains std::format after all patterns!`);
      const lines = content.split('\n');
      const newLines = [];
      let inCaseBlock = false;
      for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        if (line.includes('case YGUnitPercent')) {
          inCaseBlock = true;
          newLines.push(line);
        } else if (inCaseBlock && line.includes('std::format') && line.includes('dimension.value')) {
          // Replace the entire line
          newLines.push('      {');
          newLines.push('        std::ostringstream ss;');
          newLines.push('        ss << dimension.value << "%";');
          newLines.push('        return ss.str();');
          newLines.push('      }');
          inCaseBlock = false;
          modified = true;
          console.log(`   Line-by-line replacement at line ${i + 1}`);
        } else {
          if (line.trim() === '}' || line.trim().startsWith('case')) {
            inCaseBlock = false;
          }
          newLines.push(line);
        }
      }
      content = newLines.join('\n');
    }
  }

  if (modified) {
    try {
      // Make sure file is writable
      fs.chmodSync(filePath, 0o644);
      fs.writeFileSync(filePath, content, 'utf8');
      
      // CRITICAL VERIFICATION: Ensure patch was applied
      const verifyContent = fs.readFileSync(filePath, 'utf8');
      if (verifyContent.includes('std::format') && verifyContent.includes('dimension.value')) {
        console.log(`❌ CRITICAL ERROR: Patch FAILED for ${filePath} - file still contains std::format with dimension.value`);
        console.log(`   This WILL cause build failure!`);
        // Show the problematic lines
        const lines = verifyContent.split('\n');
        lines.forEach((line, index) => {
          if (line.includes('std::format') && line.includes('dimension.value')) {
            console.log(`   Line ${index + 1}: ${line.trim()}`);
          }
        });
        process.exit(1); // Exit with error to stop build
      }
      
      if (!verifyContent.includes('std::ostringstream') && verifyContent.includes('dimension.value') && verifyContent.includes('YGUnitPercent')) {
        console.log(`❌ CRITICAL ERROR: Patch verification failed - ostringstream not found but YGUnitPercent exists`);
        process.exit(1);
      }
      
      console.log(`✅ Applied React Native std::format fix for NDK 26 compatibility: ${filePath}`);
      return true;
    } catch (err) {
      console.log(`❌ ERROR: Could not write to ${filePath}: ${err.message}`);
      return false;
    }
  } else {
    // CRITICAL: Double-check if file still has std::format with dimension.value
    if (content.includes('std::format') && content.includes('dimension.value')) {
      console.log(`❌ CRITICAL ERROR: File ${filePath} contains std::format with dimension.value but pattern didn't match!`);
      console.log(`   This WILL cause build failure!`);
      // Show the problematic lines
      const lines = content.split('\n');
      lines.forEach((line, index) => {
        if (line.includes('std::format') && line.includes('dimension.value')) {
          console.log(`   Line ${index + 1}: ${line.trim()}`);
        }
      });
      process.exit(1); // Exit with error to stop build
    } else if (content.includes('std::format')) {
      // std::format exists but not with dimension.value - might be in comments, that's OK
      console.log(`⚠️  Note: File contains std::format but not with dimension.value (likely in comments)`);
      console.log(`✅ React Native std::format fix already applied: ${filePath}`);
      return true;
    } else {
      console.log(`✅ React Native std::format fix already applied: ${filePath}`);
      return true;
    }
  }
}

// Try multiple possible paths (local node_modules, EAS temp directories, and Gradle cache)
const homeDir = os.homedir();
const possiblePaths = [
  // Local node_modules
  path.join(__dirname, '..', 'node_modules', 'react-native', 'ReactCommon', 'react', 'renderer', 'core', 'graphicsConversions.h'),
  path.join(process.cwd(), 'node_modules', 'react-native', 'ReactCommon', 'react', 'renderer', 'core', 'graphicsConversions.h'),
  // Gradle cache (common locations)
  path.join(homeDir, '.gradle', 'caches', 'transforms', '*', 'transformed', 'react-android-*', 'prefab', 'modules', 'reactnative', 'include', 'react', 'renderer', 'core', 'graphicsConversions.h')
];

// Find and patch node_modules file
let nodeModulesPath = null;
for (const p of possiblePaths.slice(0, 2)) {
  if (fs.existsSync(p)) {
    nodeModulesPath = p;
    break;
  }
}

if (nodeModulesPath) {
  patchFile(nodeModulesPath);
} else {
  console.log('⚠️  graphicsConversions.h not found in node_modules, skipping node_modules fix');
}

// Find and patch Gradle cache files
// Gradle cache structure: [GRADLE_USER_HOME or ~/.gradle]/caches/[version]/transforms/[hash]/transformed/react-android-[version]/prefab/modules/reactnative/include/react/renderer/core/graphicsConversions.h
// Check GRADLE_USER_HOME first (project-local cache), then fall back to ~/.gradle
// ALSO check EAS temp directories and any other possible cache locations
const gradleCacheBases = [];
if (process.env.GRADLE_USER_HOME) {
  gradleCacheBases.push(path.join(process.env.GRADLE_USER_HOME, 'caches'));
}
gradleCacheBases.push(path.join(homeDir, '.gradle', 'caches'));

// Also check EAS temp build directories (common locations)
const easTempDirs = [
  '/private/var/folders',
  '/var/folders',
  os.tmpdir()
];

// Find all possible react-android directories in temp locations
for (const tempBase of easTempDirs) {
  if (fs.existsSync(tempBase)) {
    try {
      // Look for eas-build-local-nodejs directories
      const findEasDirs = (dir, depth = 0) => {
        if (depth > 4) return []; // Limit recursion
        const results = [];
        try {
          const entries = fs.readdirSync(dir);
          for (const entry of entries) {
            const fullPath = path.join(dir, entry);
            try {
              const stat = fs.statSync(fullPath);
              if (stat.isDirectory()) {
                if (entry.includes('eas-build') || entry.includes('react-android')) {
                  results.push(fullPath);
                }
                // Recursively search
                results.push(...findEasDirs(fullPath, depth + 1));
              }
            } catch (e) {
              // Skip permission errors
            }
          }
        } catch (e) {
          // Skip errors
        }
        return results;
      };
      const easDirs = findEasDirs(tempBase);
      for (const easDir of easDirs) {
        // Look for graphicsConversions.h in this directory tree
        const findGraphicsFile = (dir, depth = 0) => {
          if (depth > 6) return null;
          try {
            const entries = fs.readdirSync(dir);
            for (const entry of entries) {
              const fullPath = path.join(dir, entry);
              try {
                const stat = fs.statSync(fullPath);
                if (stat.isFile() && entry === 'graphicsConversions.h') {
                  return fullPath;
                } else if (stat.isDirectory()) {
                  const found = findGraphicsFile(fullPath, depth + 1);
                  if (found) return found;
                }
              } catch (e) {
                // Skip
              }
            }
          } catch (e) {
            // Skip
          }
          return null;
        };
        const graphicsFile = findGraphicsFile(easDir);
        if (graphicsFile) {
          console.log(`Found graphicsConversions.h in EAS temp dir: ${graphicsFile}`);
          try {
            patchFile(graphicsFile);
          } catch (e) {
            console.log(`Could not patch ${graphicsFile}: ${e.message}`);
          }
        }
      }
    } catch (e) {
      // Skip errors in temp directory search
    }
  }
}

for (const gradleCacheBase of gradleCacheBases) {
  if (!fs.existsSync(gradleCacheBase)) {
    continue;
  }
  const findGradleCacheFiles = () => {
    const results = [];
    try {
      // Check common Gradle cache versions (8.x, 7.x, etc.)
      const cacheVersions = fs.readdirSync(gradleCacheBase).filter(entry => {
        const entryPath = path.join(gradleCacheBase, entry);
        return fs.statSync(entryPath).isDirectory() && entry.match(/^\d+\.\d+/);
      });

      for (const version of cacheVersions) {
        const transformsDir = path.join(gradleCacheBase, version, 'transforms');
        if (fs.existsSync(transformsDir)) {
          const transformDirs = fs.readdirSync(transformsDir).filter(entry => {
            const entryPath = path.join(transformsDir, entry);
            return fs.statSync(entryPath).isDirectory();
          });

          for (const transformDir of transformDirs) {
            const transformedDir = path.join(transformsDir, transformDir, 'transformed');
            if (fs.existsSync(transformedDir)) {
              const reactAndroidDirs = fs.readdirSync(transformedDir).filter(entry => {
                return entry.startsWith('react-android-');
              });

              for (const reactAndroidDir of reactAndroidDirs) {
                const targetFile = path.join(transformedDir, reactAndroidDir, 'prefab', 'modules', 'reactnative', 'include', 'react', 'renderer', 'core', 'graphicsConversions.h');
                if (fs.existsSync(targetFile)) {
                  results.push(targetFile);
                }
              }
            }
          }
        }
      }
    } catch (err) {
      // Ignore errors
    }
    return results;
  };

  const gradleCacheFiles = findGradleCacheFiles();
  if (gradleCacheFiles.length > 0) {
    console.log(`Found ${gradleCacheFiles.length} Gradle cache file(s) to patch in ${gradleCacheBase}`);
    gradleCacheFiles.forEach(file => {
      try {
        const result = patchFile(file);
        if (!result) {
          console.log(`⚠️  Failed to patch ${file}`);
        }
      } catch (err) {
        console.log(`⚠️  Could not patch ${file}: ${err.message}`);
        console.log(`   Error stack: ${err.stack}`);
      }
    });
  } else {
    console.log(`No Gradle cache files found in ${gradleCacheBase}`);
  }
}

// Also try to patch the specific file mentioned in error logs if it exists
const specificCacheFile = '/Users/amirov/.gradle/caches/8.14.3/transforms/8dd563c36fdc8ed25724b885e60d3aa7/transformed/react-android-0.81.5-release/prefab/modules/reactnative/include/react/renderer/core/graphicsConversions.h';
if (fs.existsSync(specificCacheFile)) {
  console.log(`Found specific cache file from error logs, patching: ${specificCacheFile}`);
  try {
    const result = patchFile(specificCacheFile);
    if (!result) {
      console.log(`❌ CRITICAL: Failed to patch specific cache file!`);
      process.exit(1);
    }
  } catch (err) {
    console.log(`❌ CRITICAL ERROR: Could not patch specific cache file: ${err.message}`);
    process.exit(1);
  }
}

// Final verification: Check if ANY file still has the problematic std::format
console.log('\n🔍 Final verification: Checking for any remaining std::format issues...');
let hasErrors = false;

// Re-check all patched files
const allCheckedFiles = [];
if (nodeModulesPath) allCheckedFiles.push(nodeModulesPath);
if (fs.existsSync(specificCacheFile)) allCheckedFiles.push(specificCacheFile);

// Also check all Gradle cache files we found (reuse existing gradleCacheBases from above)
const verificationCacheBases = [];
if (process.env.GRADLE_USER_HOME) {
  verificationCacheBases.push(path.join(process.env.GRADLE_USER_HOME, 'caches'));
}
verificationCacheBases.push(path.join(homeDir, '.gradle', 'caches'));

for (const gradleCacheBase of verificationCacheBases) {
  if (fs.existsSync(gradleCacheBase)) {
    try {
      const cacheVersions = fs.readdirSync(gradleCacheBase).filter(entry => {
        const entryPath = path.join(gradleCacheBase, entry);
        return fs.statSync(entryPath).isDirectory() && entry.match(/^\d+\.\d+/);
      });
      for (const version of cacheVersions) {
        const transformsDir = path.join(gradleCacheBase, version, 'transforms');
        if (fs.existsSync(transformsDir)) {
          const transformDirs = fs.readdirSync(transformsDir).filter(entry => {
            return fs.statSync(path.join(transformsDir, entry)).isDirectory();
          });
          for (const transformDir of transformDirs) {
            const transformedDir = path.join(transformsDir, transformDir, 'transformed');
            if (fs.existsSync(transformedDir)) {
              const reactAndroidDirs = fs.readdirSync(transformedDir).filter(entry => {
                return entry.startsWith('react-android-');
              });
              for (const reactAndroidDir of reactAndroidDirs) {
                const targetFile = path.join(transformedDir, reactAndroidDir, 'prefab', 'modules', 'reactnative', 'include', 'react', 'renderer', 'core', 'graphicsConversions.h');
                if (fs.existsSync(targetFile)) {
                  allCheckedFiles.push(targetFile);
                }
              }
            }
          }
        }
      }
    } catch (err) {
      // Ignore
    }
  }
}

// Verify all files
for (const file of allCheckedFiles) {
  if (fs.existsSync(file)) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('std::format') && content.includes('dimension.value')) {
      console.log(`❌ CRITICAL: ${file} still contains std::format with dimension.value!`);
      hasErrors = true;
    }
  }
}

if (hasErrors) {
  console.log('\n❌ BUILD WILL FAIL - std::format issues detected!');
  process.exit(1);
} else {
  console.log('✅ All files verified - no std::format issues found');
  console.log('✅ Build should succeed now!');
}

