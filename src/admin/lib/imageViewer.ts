import Viewer from 'viewerjs';
import 'viewerjs/dist/viewer.css';

export interface AdminImageViewerItem {
  url: string;
  alt?: string;
}

let activeViewer: Viewer | null = null;
let activeContainer: HTMLElement | null = null;

const cleanupActiveViewer = () => {
  if (activeViewer) {
    try {
      activeViewer.destroy();
    } catch {
      // ignore destroy race
    }
    activeViewer = null;
  }
  if (activeContainer) {
    activeContainer.remove();
    activeContainer = null;
  }
};

/**
 * Opens an image (or a multi-image gallery from the same conversation) in a
 * full-featured Viewer.js lightbox (thumbnail navbar, prev/next, zoom, rotate,
 * flip, pan, keyboard arrows & Esc). Automatically cleans up on close.
 */
export const openAdminImageViewer = (
  url: string,
  alt = '图片预览',
  gallery?: AdminImageViewerItem[],
  initialIndex = 0,
): void => {
  if (typeof document === 'undefined') return;
  const rawItems: AdminImageViewerItem[] =
    gallery && gallery.length > 0
      ? gallery.filter((item) => Boolean(item?.url))
      : url
        ? [{ url, alt }]
        : [];
  if (rawItems.length === 0) return;

  cleanupActiveViewer();

  const safeIndex = Math.min(Math.max(0, initialIndex), rawItems.length - 1);
  const hasMultiple = rawItems.length > 1;

  const container = document.createElement('ul');
  container.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;margin:0;padding:0;list-style:none;';
  rawItems.forEach((item, index) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.src = item.url;
    img.alt = item.alt || (hasMultiple ? `图片 ${index + 1}` : alt);
    img.referrerPolicy = 'no-referrer';
    li.appendChild(img);
    container.appendChild(li);
  });
  document.body.appendChild(container);
  activeContainer = container;

  let currentIndex = safeIndex;

  const viewer = new Viewer(container, {
    inline: false,
    initialViewIndex: safeIndex,
    navbar: hasMultiple,
    navigation: hasMultiple,
    loop: true,
    title: [
      1,
      (image) => {
        const label = rawItems[currentIndex]?.alt || image.alt || alt;
        return hasMultiple ? `${label}（${currentIndex + 1} / ${rawItems.length}）` : label;
      },
    ],
    toolbar: {
      zoomIn: true,
      zoomOut: true,
      oneToOne: true,
      reset: true,
      prev: hasMultiple,
      play: false,
      next: hasMultiple,
      rotateLeft: true,
      rotateRight: true,
      flipHorizontal: true,
      flipVertical: true,
    },
    transition: true,
    movable: true,
    zoomable: true,
    rotatable: true,
    scalable: true,
    keyboard: true,
    slideOnTouch: true,
    backdrop: true,
    zIndex: 2500,
    view(event) {
      currentIndex = event.detail.index;
    },
    hidden() {
      cleanupActiveViewer();
    },
  });

  activeViewer = viewer;
  viewer.show();
};
