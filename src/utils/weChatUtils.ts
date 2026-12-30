/**
 * 微信浏览器检测工具
 */

export const isWeChatBrowser = (): boolean => {
    if (typeof window === 'undefined') return false;
    return /micromessenger/.test(navigator.userAgent.toLowerCase());
};

export const getCurrentPageUrl = (): string => {
    if (typeof window === 'undefined') return '';
    return window.location.href;
};

export const copyToClipboard = async (text: string): Promise<boolean> => {
    if (typeof document === 'undefined') return false;
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // Fall through to execCommand fallback below.
        }
    }
    try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.setAttribute('readonly', '');
        textArea.style.position = 'fixed';
        textArea.style.top = '0';
        textArea.style.left = '0';
        textArea.style.width = '1px';
        textArea.style.height = '1px';
        textArea.style.padding = '0';
        textArea.style.border = '0';
        textArea.style.outline = 'none';
        textArea.style.boxShadow = 'none';
        textArea.style.background = 'transparent';
        textArea.style.opacity = '0';
        textArea.style.fontSize = '16px';
        textArea.style.pointerEvents = 'none';
        document.body.appendChild(textArea);
        textArea.focus({ preventScroll: true });
        textArea.select();
        textArea.setSelectionRange(0, text.length);
        const result = document.execCommand('copy');
        document.body.removeChild(textArea);
        return result;
    } catch {
        return false;
    }
};

