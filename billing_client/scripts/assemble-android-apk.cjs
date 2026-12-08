const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function hasJlink(dir) {
  if (!dir) return false;
  if (/redhat\.java|\.cursor[\\/]extensions/i.test(dir)) return false;
  return (
    fs.existsSync(path.join(dir, 'bin', 'jlink.exe')) ||
    fs.existsSync(path.join(dir, 'bin', 'jlink'))
  );
}

const jdk = [
  'C:\\Program Files\\Java\\jdk-21',
  'C:\\Program Files\\Java\\jdk-17',
  'C:\\Program Files\\Android\\Android Studio\\jbr',
  process.env.JAVA_HOME,
].find(hasJlink);

if (!jdk) {
  console.error(
    'No JDK with jlink found. Install JDK 17/21 or Android Studio, then retry npm run android:apk.'
  );
  process.exit(1);
}

console.log('Using JDK:', jdk);

const env = { ...process.env, JAVA_HOME: jdk };
env.PATH = path.join(jdk, 'bin') + path.delimiter + env.PATH;

const androidDir = path.join(__dirname, '..', 'android');
const gradle = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const result = spawnSync(gradle, ['assembleDebug'], {
  cwd: androidDir,
  env,
  stdio: 'inherit',
  shell: true,
});

process.exit(result.status ?? 1);
