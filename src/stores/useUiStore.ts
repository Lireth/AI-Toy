import { create } from 'zustand';
import { IS_LOCAL_DEV } from '../constants';

interface WebsiteModalOptions {
  websiteId?: string;
  defaultPageId?: string;
  defaultCategoryId?: string;
  initialUrl?: string;
  initialName?: string;
}

interface PageModalOptions {
  pageId?: string;
}

interface CategoryModalOptions {
  categoryId?: string;
  pageId?: string;
}

interface UiStore {
  searchOpen: boolean;
  shortcutsOpen: boolean;
  mobileSidebarOpen: boolean;
  websiteModal: (WebsiteModalOptions & { open: boolean }) | null;
  pageModal: (PageModalOptions & { open: boolean }) | null;
  categoryModal: (CategoryModalOptions & { open: boolean }) | null;
  importRequestCount: number;

  triggerImport: () => void;
  setSearchOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  openWebsiteModal: (options?: WebsiteModalOptions) => void;
  closeWebsiteModal: () => void;
  openPageModal: (options?: PageModalOptions) => void;
  closePageModal: () => void;
  openCategoryModal: (options?: CategoryModalOptions) => void;
  closeCategoryModal: () => void;
}

export const useUiStore = create<UiStore>()((set) => ({
  searchOpen: false,
  shortcutsOpen: false,
  mobileSidebarOpen: false,
  websiteModal: null,
  pageModal: null,
  categoryModal: null,
  importRequestCount: 0,

  triggerImport: () => set((s) => ({ importRequestCount: s.importRequestCount + 1 })),
  setSearchOpen: (open) => set({ searchOpen: open }),
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
  openWebsiteModal: (options) => {
    if (!IS_LOCAL_DEV) return;
    set({ websiteModal: { open: true, ...options } });
  },
  closeWebsiteModal: () => set({ websiteModal: null }),
  openPageModal: (options) => {
    if (!IS_LOCAL_DEV) return;
    set({ pageModal: { open: true, ...options } });
  },
  closePageModal: () => set({ pageModal: null }),
  openCategoryModal: (options) => {
    if (!IS_LOCAL_DEV) return;
    set({ categoryModal: { open: true, ...options } });
  },
  closeCategoryModal: () => set({ categoryModal: null }),
}));
