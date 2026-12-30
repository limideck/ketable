import React, { useEffect, useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) && !('MSStream' in window);
    setIsIOS(ios);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const promptInstall = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setIsInstalled(true);
    setDeferredPrompt(null);
    return outcome === 'accepted';
  };

  return {
    canInstall: !isInstalled && (Boolean(deferredPrompt) || isIOS),
    hasNativePrompt: Boolean(deferredPrompt),
    isIOS,
    isInstalled,
    isOffline,
    promptInstall,
  };
}

export function PWAInstallButton() {
  const { canInstall, hasNativePrompt, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (!canInstall) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (hasNativePrompt) void promptInstall();
          else if (isIOS) setShowIOSGuide(true);
        }}
        title="安装到桌面作为独立应用"
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DEE0E3] bg-white hover:bg-[#F5F6F7] text-[12px] font-medium text-[#1F2329] transition-colors shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[#3370FF]" />
        <span className="hidden md:inline">安装应用</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowIOSGuide(false);
          }}
        >
          <div className="w-full max-w-xs bg-white rounded-xl border border-[#DEE0E3] p-5 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-[14px] font-semibold text-[#1F2329]">添加到主屏幕</h4>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 rounded hover:bg-[#F5F6F7] text-[#646A73]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2 text-[12.5px] text-[#4E5969] leading-relaxed">
              <li className="flex items-center gap-2">
                <span>1. 点击浏览器底部的分享按钮</span>
                <Share className="w-3.5 h-3.5 text-[#3370FF] shrink-0" />
              </li>
              <li>2. 在菜单中选择「添加到主屏幕」</li>
              <li>3. 点击右上角「添加」即可独立启动</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const { isOffline } = usePWAInstall();
  if (!isOffline) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[80] flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1F2329] text-white text-[12.5px] shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-[#FFB020]" />
      <span>当前处于离线状态，已展示本地缓存内容</span>
    </div>
  );
}
