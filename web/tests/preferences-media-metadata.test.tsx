import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_PREFERENCES_KEY, updateDevicePreferences } from "@/hooks/useDevicePreferences";

const mocks = vi.hoisted(() => ({
  // Stands in for the server call; the mutation around it is React Query's own.
  updateUserSetting: vi.fn(),
  refetchSettings: vi.fn(),
  showErrorToast: vi.fn(),
  generalSetting: {
    locale: "en",
    memoVisibility: "PRIVATE",
    theme: "system",
    saveMediaMetadata: false,
    hideSidebarTags: false,
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    currentUser: { name: "users/alice" },
    userGeneralSetting: mocks.generalSetting,
    refetchSettings: mocks.refetchSettings,
  }),
}));

vi.mock("@/hooks/useUserQueries", async () => {
  const { useMutation } = await import("@tanstack/react-query");
  return {
    useUpdateUserGeneralSetting: () =>
      useMutation({ mutationFn: (variables: { generalSetting: object; updateMask: string[] }) => mocks.updateUserSetting(variables) }),
  };
});

vi.mock("@/lib/toast", () => ({ showErrorToast: mocks.showErrorToast }));

vi.mock("@/utils/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/i18n")>()),
  loadLocale: vi.fn(),
  useTranslate: () => (key: string) => key,
}));

vi.mock("@/utils/theme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/theme")>()),
  loadTheme: vi.fn(),
}));

import PreferencesSection from "@/components/Settings/PreferencesSection";

const renderPreferences = () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return render(<PreferencesSection />, { wrapper });
};

const sidebarTagsSwitch = () => screen.getByRole("switch", { name: "setting.preference.show-sidebar-tags" });

const deferred = () => {
  let reject!: (reason: unknown) => void;
  const promise = new Promise<never>((_, rej) => {
    reject = rej;
  });
  return { promise, reject };
};

describe("PreferencesSection", () => {
  beforeEach(() => {
    mocks.updateUserSetting.mockReset().mockResolvedValue({});
    mocks.refetchSettings.mockReset().mockResolvedValue(undefined);
    mocks.showErrorToast.mockReset();
    mocks.generalSetting.hideSidebarTags = false;
    localStorage.clear();
    // handleError logs what it reports.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("updates the account setting with the save_media_metadata field mask", async () => {
    renderPreferences();

    fireEvent.click(screen.getByRole("switch", { name: "setting.preference.save-media-metadata" }));

    await waitFor(() => expect(mocks.updateUserSetting).toHaveBeenCalledOnce());
    expect(mocks.updateUserSetting).toHaveBeenCalledWith({
      generalSetting: { saveMediaMetadata: true },
      updateMask: ["save_media_metadata"],
    });
  });

  it("toggles device preferences in this browser without touching the account setting", () => {
    renderPreferences();

    fireEvent.click(screen.getByRole("switch", { name: "memo.link-preview" }));
    fireEvent.click(screen.getByRole("switch", { name: "setting.preference.double-click-edit" }));
    fireEvent.click(screen.getByRole("switch", { name: "memo.compact-mode" }));
    fireEvent.click(screen.getByRole("switch", { name: "memo.full-width" }));
    fireEvent.click(screen.getByRole("switch", { name: "memo.include-comments" }));

    expect(JSON.parse(localStorage.getItem(DEVICE_PREFERENCES_KEY) ?? "null")).toEqual({
      linkPreview: false,
      doubleClickEdit: true,
      compactMode: true,
      fullWidth: true,
      includeComments: true,
      // Not toggled here: it stays on, its default.
      keepOnDevice: true,
    });
    expect(mocks.updateUserSetting).not.toHaveBeenCalled();

    act(() => updateDevicePreferences({ linkPreview: true }));
    expect(screen.getByRole("switch", { name: "memo.link-preview" })).toBeChecked();
  });

  it("shows sidebar tags by default and saves hiding them to the account", async () => {
    renderPreferences();

    expect(sidebarTagsSwitch()).toBeChecked();
    fireEvent.click(sidebarTagsSwitch());

    await waitFor(() => expect(mocks.refetchSettings).toHaveBeenCalledOnce());
    expect(mocks.updateUserSetting).toHaveBeenCalledOnce();
    expect(mocks.updateUserSetting).toHaveBeenCalledWith({
      generalSetting: { hideSidebarTags: true },
      updateMask: ["hide_sidebar_tags"],
    });
    // The choice belongs to the account: nothing is kept in this browser.
    expect(localStorage.length).toBe(0);
    expect(mocks.showErrorToast).not.toHaveBeenCalled();
  });

  it("turns sidebar tags back on for an account that hid them", async () => {
    mocks.generalSetting.hideSidebarTags = true;
    renderPreferences();

    expect(sidebarTagsSwitch()).not.toBeChecked();
    fireEvent.click(sidebarTagsSwitch());

    await waitFor(() => expect(mocks.refetchSettings).toHaveBeenCalledOnce());
    expect(mocks.updateUserSetting).toHaveBeenCalledWith({
      generalSetting: { hideSidebarTags: false },
      updateMask: ["hide_sidebar_tags"],
    });
  });

  it("reports a failed sidebar tags save instead of leaving the switch silently unchanged", async () => {
    mocks.updateUserSetting.mockRejectedValue(new Error("server said no"));
    renderPreferences();

    fireEvent.click(sidebarTagsSwitch());

    await waitFor(() => expect(mocks.showErrorToast).toHaveBeenCalledOnce());
    expect(mocks.showErrorToast).toHaveBeenCalledWith("setting.preference.show-sidebar-tags-save-failed: server said no");
    expect(mocks.refetchSettings).not.toHaveBeenCalled();
    // Still the saved value, and usable again for another try.
    await waitFor(() => expect(sidebarTagsSwitch()).toBeEnabled());
    expect(sidebarTagsSwitch()).toBeChecked();
  });

  it("still reports a failed sidebar tags save after the Preferences page has closed", async () => {
    const save = deferred();
    mocks.updateUserSetting.mockReturnValue(save.promise);
    const { unmount } = renderPreferences();

    fireEvent.click(sidebarTagsSwitch());
    await waitFor(() => expect(mocks.updateUserSetting).toHaveBeenCalledOnce());
    unmount();
    save.reject(new Error("server said no"));

    await waitFor(() => expect(mocks.showErrorToast).toHaveBeenCalledOnce());
    expect(mocks.showErrorToast).toHaveBeenCalledWith("setting.preference.show-sidebar-tags-save-failed: server said no");
  });

  it("reports a settings reload that fails after the sidebar tags save went through", async () => {
    mocks.refetchSettings.mockRejectedValue(new Error("network down"));
    renderPreferences();

    fireEvent.click(sidebarTagsSwitch());

    await waitFor(() => expect(mocks.showErrorToast).toHaveBeenCalledOnce());
    expect(mocks.updateUserSetting).toHaveBeenCalledOnce();
    expect(mocks.showErrorToast).toHaveBeenCalledWith("setting.preference.settings-reload-failed: network down");
  });
});
