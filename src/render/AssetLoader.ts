import { ASSETS } from './PlaceholderSprites';

/**
 * 像素精灵表加载器：
 * 读取 assets_manifest.json 的 src，加载 public/assets 下的 PNG。
 * 未加载完成或文件缺失时，渲染层自动回退到程序化占位绘制。
 */
export class AssetLoader {
  private images = new Map<string, HTMLImageElement>();
  private failed = new Set<string>();

  constructor() {
    if (typeof Image === 'undefined') return;
    for (const id of Object.keys(ASSETS)) {
      const spec = ASSETS[id];
      if (!spec?.src) continue;
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0) this.images.set(id, img);
      };
      img.onerror = () => {
        this.failed.add(id);
      };
      img.src = spec.src;
    }
  }

  get(id: string): HTMLImageElement | null {
    const img = this.images.get(id);
    if (!img) return null;
    if (!img.complete || img.naturalWidth === 0) return null;
    return img;
  }

  get ready(): number {
    return this.images.size;
  }

  get missing(): number {
    return this.failed.size;
  }
}
