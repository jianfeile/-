import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, X } from 'lucide-react';
import { isDemoMode } from '../api/client';
import { copyText, getRefLink } from '../utils/format';
import { downloadCanvasPng, generatePosterCanvas, generateSix, getPosterFilename, PosterKind } from '../utils/poster';

interface PosterModalProps {
  open: boolean;
  refCode: string; // '' for homepage
  refName: string;
  totalQuestions: number;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const TABS: Array<{ key: PosterKind; label: string; hint: string; needsRef?: boolean }> = [
  { key: 'six', label: '六张一组', hint: '小红书一篇笔记放这 6 张，朋友圈挑 1、2、6。真实截图，二维码在第 6 张' },
  { key: 'solo', label: '单图', hint: '一张说完：标题、真实截图、二维码。发朋友圈单图、转群、打印都用这张' },
  { key: 'recall', label: '机经', hint: '主打机经：65 场考生回忆、反复出现的题，最吸引人' },
  { key: 'quiz', label: '这题你会吗', hint: '放一道官方题，答案扫码看。适合引人互动，可以换题' },
  { key: 'friend', label: '朋友推荐', hint: '以推荐人的名字开头，像朋友在说话，适合发朋友圈', needsRef: true },
  { key: 'main', label: '综合', hint: '题库、机经、模考、速记一张说清' },
  { key: 'csp', label: '多年卡', hint: '只讲多年居留卡，发给办多年卡的人' },
  { key: 'cr', label: '十年卡', hint: '只讲十年居留卡' },
  { key: 'nat', label: '入籍', hint: '只讲入籍' },
  { key: 'guide', label: '桌面教程', hint: '教已经在用的人把网站放到手机桌面' },
  { key: 'qr', label: '只要二维码', hint: '自己设计海报时用' },
];

export const PosterModal: React.FC<PosterModalProps> = ({
  open,
  refCode,
  refName,
  totalQuestions,
  onClose,
  onToast,
}) => {
  const [kind, setKind] = useState<PosterKind>('six');
  const [pick, setPick] = useState(0);
  const [sixUrls, setSixUrls] = useState<string[]>([]);
  const sixRef = useRef<HTMLCanvasElement[]>([]);
  const [loading, setLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isFallback, setIsFallback] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const link = getRefLink(refCode);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setPreviewUrl('');
    setSixUrls([]);

    if (kind === 'six') {
      generateSix(link)
        .then((cs) => {
          if (cancelled) return;
          if (!cs) { onToast('这套海报需要在网站上打开后台才能生成'); return; }
          sixRef.current = cs;
          setSixUrls(cs.map((c) => c.toDataURL('image/png')));
        })
        .catch(() => { if (!cancelled) onToast('海报生成失败，请稍后再试'); })
        .finally(() => { if (!cancelled) setLoading(false); });
      return () => { cancelled = true; };
    }

    generatePosterCanvas(kind, { link, total: totalQuestions || 617, name: refName, pick }, isDemoMode())
      .then(({ canvas, isFallback: fb }) => {
        if (cancelled) return;
        canvasRef.current = canvas;
        setIsFallback(fb);
        setPreviewUrl(canvas.toDataURL('image/png'));
      })
      .catch(() => {
        if (!cancelled) onToast('海报生成失败，请稍后再试');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, kind, link, totalQuestions, onToast, refName, pick]);

  if (!open) return null;

  const filename = getPosterFilename(refCode, kind);

  const handleCopyLink = async () => {
    const ok = await copyText(link);
    onToast(ok ? '推广链接已复制' : '复制失败，请手动复制');
  };

  const handleDownloadSix = async () => {
    for (let i = 0; i < sixRef.current.length; i++) {
      downloadCanvasPng(sixRef.current[i], `kaocivique-${refCode || 'home'}-${i + 1}.png`);
      await new Promise((r) => setTimeout(r, 600));          // browsers drop downloads fired at once
    }
    onToast('6 张图开始下载');
  };
  const handleDownload = () => {
    if (kind === 'six') { void handleDownloadSix(); return; }
    if (!canvasRef.current) return;
    downloadCanvasPng(canvasRef.current, filename);
    onToast('已开始下载 PNG');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-white dark:bg-[#131C18] border border-[#E4EAE7] dark:border-[#223029] rounded-t-3xl sm:rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E4EAE7] dark:border-[#223029]">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#101815] dark:text-[#EDF3F0] truncate">
              {refName || '官网直接推广'}
            </h3>
            <p className="text-xs text-[#5C6B64] dark:text-[#93A69D] truncate">{link}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C6B64] hover:bg-[#F3F6F4] dark:hover:bg-[#1A2620]"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="海报种类">
            {TABS.filter((tab) => !tab.needsRef || refCode).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setKind(tab.key)}
                role="tab"
                aria-selected={kind === tab.key}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors whitespace-nowrap ${
                  kind === tab.key
                    ? 'bg-[#00A66C] border-[#00A66C] text-white'
                    : 'bg-white dark:bg-[#1A2620] border-[#DCE4E0] dark:border-[#26362E] text-[#34453E] dark:text-[#C6D3CD]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-xs text-[#5C6B64] dark:text-[#93A69D]">{TABS.find((t) => t.key === kind)?.hint}</p>
            {kind === 'quiz' && (
              <button type="button" onClick={() => setPick((p) => p + 1)} className="shrink-0 min-h-[36px] px-3 rounded-full border border-[#DCE4E0] dark:border-[#26362E] text-xs font-semibold text-[#00704A] dark:text-[#4AD29E]">
                换一题
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col items-center">
          {loading ? (
            <div className="w-full max-w-[280px] aspect-3/4 rounded-xl bg-[#F1F5F3] dark:bg-[#1A2620] animate-pulse flex items-center justify-center text-sm text-[#5C6B64] dark:text-[#93A69D]">
              正在生成图片…
            </div>
          ) : kind === 'six' && sixUrls.length ? (
            <>
              <div className="grid grid-cols-3 gap-2 w-full">
                {sixUrls.map((u, i) => (
                  <figure key={i} className="m-0">
                    <img src={u} alt={`第 ${i + 1} 张`} style={{ WebkitTouchCallout: 'default' }} className="w-full h-auto rounded-lg border border-[#E4EAE7] dark:border-[#223029]" />
                    <figcaption className="mt-1 text-center text-[11px] text-[#5C6B64] dark:text-[#93A69D]">{i + 1}/6</figcaption>
                  </figure>
                ))}
              </div>
              <p className="mt-3 text-xs text-center text-[#5C6B64] dark:text-[#93A69D]">手机上长按每张图保存；电脑上点“下载”一次拿到 6 张</p>
            </>
          ) : previewUrl ? (
            <>
              <img
                src={previewUrl}
                alt={filename}
                style={{ WebkitTouchCallout: 'default' }}
                className={`rounded-xl border border-[#E4EAE7] dark:border-[#223029] shadow-xs ${
                  kind === 'qr' ? 'w-56 h-56' : 'w-full max-w-[290px] h-auto'
                }`}
              />
              <p className="mt-3 text-xs text-center text-[#5C6B64] dark:text-[#93A69D]">
                手机上可长按上方图片直接保存
                {isFallback ? ' · 当前为演示模式占位图' : ''}
              </p>
            </>
          ) : null}
        </div>

        <div className="px-5 py-3.5 pb-6 sm:pb-3.5 border-t border-[#E4EAE7] dark:border-[#223029] flex items-center gap-2.5 bg-[#FAFBFB] dark:bg-[#0F1713]">
          <button
            type="button"
            onClick={handleCopyLink}
            className="min-h-[44px] flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE4E0] dark:border-[#2A3A32] text-sm font-medium text-[#101815] dark:text-[#EDF3F0] hover:bg-[#F1F5F3] dark:hover:bg-[#1A2620] whitespace-nowrap"
          >
            <Copy className="w-4 h-4" />
            <span>复制链接</span>
          </button>
          <button
            type="button"
            disabled={loading || !previewUrl}
            onClick={handleDownload}
            className="min-h-[44px] flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#00A66C] hover:bg-[#00704A] text-white text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>下载 PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
};
