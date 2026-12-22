import { create } from 'zustand';
import { IS_LOCAL_DEV } from '../constants';

interface WebsiteModalOptions {
  websiteId?: string;
  defaultPageId?: string;
  defaultCategoryId?: string;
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
  mobileSidebarOpen: boolean;
  websiteModal: (WebsiteModalOptions & { open: boolean }) | null;
  pageModal: (PageModalOptions & { open: boolean }) | null;
  categoryModal: (CategoryModalOptions & { open: boolean }) | null;
  profileOpen: boolean;
  importRequestCount: number;

  triggerImport: () => void;
  setSearchOpen: (open: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  openWebsiteModal: (options?: WebsiteModalOptions) => void;
  closeWebsiteModal: () => void;
  openPageModal: (options?: PageModalOptions) => void;
  closePageModal: () => void;
  openCategoryModal: (options?: CategoryModalOptions) => void;
  closeCategoryModal: () => void;
  setProfileOpen: (open: boolean) => void;
}

export const useUiStore = create<UiStore>()((set) => ({
  searchOpen: false,
  mobileSidebarOpen: false,
  websiteModal: null,
  pageModal: null,
  categoryModal: null,
  profileOpen: false,
  importRequestCount: 0,

  triggerImport: () => set((s) => ({ importRequestCount: s.importRequestCount + 1 })),
  setSearchOpen: (open) => set({ searchOpen: open }),
  setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
  openWebsiteModal: (options) => {
    if (!IS_LOCAL_DEV && !options?.websiteId) return;
    set({ websiteModal: { open: true, ...options } });
  },
  closeWebsiteModal: () => set({ websiteModal: null }),
  openPageModal: (options) => set({ pageModal: { open: true, ...options } }),
  closePageModal: () => set({ pageModal: null }),
  openCategoryModal: (options) => set({ categoryModal: { open: true, ...options } }),
  closeCategoryModal: () => set({ categoryModal: null }),
  setProfileOpen: (open) => set({ profileOpen: open }),
}));
