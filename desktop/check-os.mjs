import os from 'os';

export function detectStrictSupportedOs() {
  const platform = process.platform;
  const release = os.release();

  if (platform === 'linux') {
    return {
      supported: true,
      platform: 'linux',
      label: `Linux (${os.arch()})`,
      release,
    };
  }

  if (platform === 'win32') {
    const parts = release.split('.').map((n) => Number.parseInt(n, 10) || 0);
    const [major = 0, minor = 0, build = 0] = parts;

    if (major === 6 && minor === 1) {
      return {
        supported: true,
        platform: 'win7',
        label: `Windows 7 (${release}, ${os.arch()})`,
        release,
      };
    }

    if (major === 10 && build >= 22000) {
      return {
        supported: true,
        platform: 'win11',
        label: `Windows 11 (${release}, ${os.arch()})`,
        release,
      };
    }

    if (major === 10) {
      return {
        supported: true,
        platform: 'win10',
        label: `Windows 10 (${release}, ${os.arch()})`,
        release,
      };
    }

    return {
      supported: false,
      platform: 'win-unsupported',
      label: `Windows nesuportat (${release}) — sunt permise strict Windows 7, 10 și 11.`,
      release,
    };
  }

  return {
    supported: false,
    platform,
    label: `Sistem de operare nesuportat (${platform}) — aplicația rulează strict pe Windows 7, 10, 11 și Linux.`,
    release,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const targetArg = process.argv.find((a) => a.startsWith('--target='));
  const target = targetArg ? targetArg.split('=')[1] : null;
  const allowedTargets = new Set(['win7', 'win10', 'win11', 'win', 'linux']);

  if (target && !allowedTargets.has(target)) {
    console.error(`Target nesuportat: "${target}". Sunt permise strict: win7, win10, win11, linux.`);
    process.exit(1);
  }

  const info = detectStrictSupportedOs();
  if (!info.supported) {
    console.error(info.label);
    process.exit(1);
  }
  console.log(`OS compatibil detectat: ${info.label}`);
}
