export interface YRetroDesktopBridge {
  isDesktop: boolean;
  platform: string;
  buzzWindow: () => void;
  flashWindow: (title: string, body: string) => void;
  updatePresence: (statusLabel: string) => void;
  onAppExit?: (cb: () => void) => () => void;
  uninstallApp?: () => Promise<boolean>;
  getOsInfo: () => Promise<{
    isDesktop: boolean;
    platform: string;
    osLabel: string;
    arch: string;
    release: string;
  }>;
}

declare global {
  interface Window {
    yretroDesktop?: YRetroDesktopBridge;
  }
}

export type ClientOsId = 'win7' | 'win10' | 'win11' | 'linux' | 'unsupported';

export interface ClientOsInfo {
  id: ClientOsId;
  label: string;
  supported: boolean;
  isDesktopClient: boolean;
}

export async function detectClientPlatform(): Promise<ClientOsInfo> {
  if (typeof window !== 'undefined' && window.yretroDesktop) {
    try {
      const info = await window.yretroDesktop.getOsInfo();
      const id = (info.platform as ClientOsId) || 'linux';
      return {
        id,
        label: info.osLabel,
        supported: id === 'win7' || id === 'win10' || id === 'win11' || id === 'linux',
        isDesktopClient: true,
      };
    } catch {
      // fall back to browser UA detection
    }
  }

  if (typeof navigator === 'undefined') {
    return {
      id: 'linux',
      label: 'Linux',
      supported: true,
      isDesktopClient: false,
    };
  }

  const ua = navigator.userAgent;

  if (/Android|iPhone|iPad|iPod|Mac OS X|Macintosh/i.test(ua)) {
    return {
      id: 'unsupported',
      label: /Mac/i.test(ua) ? 'macOS (nesuportat pentru client nativ)' : 'Mobil (nesuportat pentru client nativ)',
      supported: false,
      isDesktopClient: false,
    };
  }

  if (/Windows NT 6\.1/i.test(ua)) {
    return {
      id: 'win7',
      label: 'Windows 7',
      supported: true,
      isDesktopClient: false,
    };
  }

  if (/Windows NT 10\.0/i.test(ua)) {
    const navAny = navigator as Navigator & {
      userAgentData?: {
        getHighEntropyValues?: (hints: string[]) => Promise<{ platformVersion?: string }>;
      };
    };
    try {
      const hints = await navAny.userAgentData?.getHighEntropyValues?.(['platformVersion']);
      const majorVer = Number.parseInt((hints?.platformVersion || '0').split('.')[0] || '0', 10);
      if (majorVer >= 13) {
        return {
          id: 'win11',
          label: 'Windows 11',
          supported: true,
          isDesktopClient: false,
        };
      }
    } catch {
      // ignore UA hints fallback
    }
    return {
      id: 'win10',
      label: 'Windows 10 / 11',
      supported: true,
      isDesktopClient: false,
    };
  }

  if (/Windows NT/i.test(ua)) {
    return {
      id: 'unsupported',
      label: 'Versiune Windows nesuportată (necesită Windows 7, 10 sau 11)',
      supported: false,
      isDesktopClient: false,
    };
  }

  if (/Linux|X11/i.test(ua)) {
    return {
      id: 'linux',
      label: 'Linux',
      supported: true,
      isDesktopClient: false,
    };
  }

  return {
    id: 'unsupported',
    label: 'Sistem nesuportat (necesită Windows 7, 10, 11 sau Linux)',
    supported: false,
    isDesktopClient: false,
  };
}
