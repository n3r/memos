import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_PREFERENCES_KEY, updateDevicePreferences } from "@/hooks/useDevicePreferences";

const DEFAULT_GENERAL_SETTING = {
  locale: "en",
  memoVisibility: "PRIVATE",
  theme: "system",
  saveMediaMetadata: false,
  hideSidebarTags: false,
};

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
  refetchSettings: vi.fn(),
  showErrorToast: vi.fn(),
  generalSetting: {} as Record<string, unknown>,
}));

vi.mock("@/lib/toast", () => ({ showErrorToast: mocks.showErrorToast }));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    currentUser: { name: "users/alice" },
    userGeneralSetting: mocks.generalSetting,
    refetchSettings: mocks.refetchSettings,
  }),
}));

vi.mock("@/hooks/useUserQueries", () => ({
  useUpdateUserGeneralSetting: () => ({ mutate: mocks.mutate, mutateAsync: mocks.mutateAsync, isPending: false }),
}));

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

describe("PreferencesSection", () => {
  beforeEach(() => {
    mocks.mutate.mockReset();
    mocks.mutateAsync.mockReset().mockResolvedValue(undefined);
    mocks.showErrorToast.mockReset();
    mocks.refetchSettings.mockReset().mockResolvedValue(undefined);
    mocks.generalSetting = { ...DEFAULT_GENERAL_SETTING };
    localStorage.clear();
  });

  it("shows sidebar tags by default and saves hiding them to the account", async () => {
    render(<PreferencesSection />);

    const sidebarTags = screen.getByRole("switch", { name: "setting.preference.show-sidebar-tags" });
    expect(sidebarTags).toBeChecked();
    fireEvent.click(sidebarTags);

    expect(mocks.mutateAsync).toHaveBeenCalledExactlyOnceWith({
      generalSetting: { hideSidebarTags: true },
      updateMask: ["hide_sidebar_tags"],
    });
    await waitFor(() => expect(mocks.refetchSettings).toHaveBeenCalledOnce());
    expect(mocks.showErrorToast).not.toHaveBeenCalled();
    // Saved to the account, not kept in this browser.
    expect(localStorage.length).toBe(0);
  });

  it("turns sidebar tags back on from a hidden account setting", () => {
    mocks.generalSetting = { ...DEFAULT_GENERAL_SETTING, hideSidebarTags: true };
    render(<PreferencesSection />);

    const sidebarTags = screen.getByRole("switch", { name: "setting.preference.show-sidebar-tags" });
    expect(sidebarTags).not.toBeChecked();
    fireEvent.click(sidebarTags);

    expect(mocks.mutateAsync).toHaveBeenCalledExactlyOnceWith({
      generalSetting: { hideSidebarTags: false },
      updateMask: ["hide_sidebar_tags"],
    });
  });

  it("reports a failed sidebar tags save instead of leaving the switch silently unchanged", async () => {
    mocks.mutateAsync.mockRejectedValue(new Error("server said no"));
    render(<PreferencesSection />);

    fireEvent.click(screen.getByRole("switch", { name: "setting.preference.show-sidebar-tags" }));

    await waitFor(() => expect(mocks.showErrorToast).toHaveBeenCalledWith("server said no"));
    expect(mocks.refetchSettings).not.toHaveBeenCalled();
    expect(screen.getByRole("switch", { name: "setting.preference.show-sidebar-tags" })).toBeChecked();
  });

  it("still reports a failed sidebar tags save after the Preferences page has closed", async () => {
    let rejectSave: (error: Error) => void = () => {};
    mocks.mutateAsync.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectSave = reject;
      }),
    );
    const { unmount } = render(<PreferencesSection />);

    fireEvent.click(screen.getByRole("switch", { name: "setting.preference.show-sidebar-tags" }));
    unmount();
    rejectSave(new Error("server said no"));

    await waitFor(() => expect(mocks.showErrorToast).toHaveBeenCalledWith("server said no"));
  });

  it("reports a settings reload that fails after the sidebar tags save went through", async () => {
    mocks.refetchSettings.mockRejectedValue(new Error("reload failed"));
    render(<PreferencesSection />);

    fireEvent.click(screen.getByRole("switch", { name: "setting.preference.show-sidebar-tags" }));

    await waitFor(() => expect(mocks.showErrorToast).toHaveBeenCalledWith("reload failed"));
    expect(mocks.mutateAsync).toHaveBeenCalledOnce();
  });

  it("updates the account setting with the save_media_metadata field mask", () => {
    render(<PreferencesSection />);

    fireEvent.click(screen.getByRole("switch", { name: "setting.preference.save-media-metadata" }));

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mocks.mutate.mock.calls[0][0]).toEqual({
      generalSetting: { saveMediaMetadata: true },
      updateMask: ["save_media_metadata"],
    });
  });

  it("toggles device preferences in this browser without touching the account setting", () => {
    render(<PreferencesSection />);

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
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.mutateAsync).not.toHaveBeenCalled();

    act(() => updateDevicePreferences({ linkPreview: true }));
    expect(screen.getByRole("switch", { name: "memo.link-preview" })).toBeChecked();
  });
});
