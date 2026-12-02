import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_ROW_BOX_CLASSES, SIDEBAR_ROW_COUNT_RAIL_CLASSES, SIDEBAR_ROW_SLOT_CLASSES } from "@/components/AppSidebar/SidebarRow";
import TagsSection from "@/components/AppSidebar/TagsSection";
import { MemoFilterProvider } from "@/contexts/MemoFilterContext";

const auth = vi.hoisted(() => ({ userGeneralSetting: undefined as { hideSidebarTags: boolean } | undefined }));

vi.mock("@/utils/i18n", () => ({ useTranslate: () => (key: string) => key }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

const renderSection = (tagCount: Record<string, number> = { a: 2, "a/b": 1 }) => {
  const ui = () => (
    <MemoryRouter>
      <MemoFilterProvider>
        <TagsSection tagCount={tagCount} scope="home" />
      </MemoFilterProvider>
    </MemoryRouter>
  );
  const result = render(ui());
  return { ...result, rerender: () => result.rerender(ui()) };
};

describe("TagsSection", () => {
  beforeEach(() => {
    localStorage.clear();
    auth.userGeneralSetting = undefined;
  });

  it("hides the whole section when the account turns sidebar tags off", () => {
    auth.userGeneralSetting = { hideSidebarTags: true };
    const { container } = renderSection();

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("heading", { name: "common.tags" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "common.tags: common.more" })).not.toBeInTheDocument();
  });

  it("shows the section before settings load, for a signed-out visitor, and for an account that keeps it on", () => {
    // No general setting: settings have not loaded yet, or nobody is signed in.
    const { rerender } = renderSection();
    expect(screen.getByRole("heading", { name: "common.tags", level: 2 })).toBeInTheDocument();

    auth.userGeneralSetting = { hideSidebarTags: false };
    rerender();
    expect(screen.getByRole("heading", { name: "common.tags", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "#a/b, setting.tags.used-count" })).toBeInTheDocument();
  });

  it("comes back as it was, in tree mode with the same branches expanded", () => {
    localStorage.setItem("tag-view-as-tree", "true");
    auth.userGeneralSetting = { hideSidebarTags: false };
    const { rerender } = renderSection();
    fireEvent.click(screen.getByLabelText("common.expand #a"));
    expect(screen.getByRole("button", { name: "#a/b, setting.tags.used-count" })).toBeInTheDocument();

    auth.userGeneralSetting = { hideSidebarTags: true };
    rerender();
    expect(screen.queryByRole("tree")).not.toBeInTheDocument();
    // Hiding the section leaves its stored layout and expansion alone.
    expect(localStorage.getItem("tag-view-as-tree")).toBe("true");
    expect(JSON.parse(localStorage.getItem("tag-tree-expanded:home") ?? "null")?.expanded).toEqual(["a"]);

    auth.userGeneralSetting = { hideSidebarTags: false };
    rerender();
    expect(screen.getByRole("tree")).toBeInTheDocument();
    expect(screen.getByLabelText("common.collapse #a")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "#a/b, setting.tags.used-count" })).toBeInTheDocument();
  });

  it("keeps the title count-free and uses the shared section action grammar", () => {
    render(
      <MemoryRouter>
        <MemoFilterProvider>
          <TagsSection tagCount={{ a: 2, "a/b": 1 }} scope="home" />
        </MemoFilterProvider>
      </MemoryRouter>,
    );

    const heading = screen.getByRole("heading", { name: "common.tags", level: 2 });
    expect(heading.parentElement).toHaveTextContent(/^common.tags$/);

    const trigger = screen.getByRole("button", { name: "common.tags: common.more" });
    expect(trigger).toHaveClass("mu-button", "mu-button-ghost", "mu-button-icon", "mu-s-xs");
    expect(trigger.querySelector("svg")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "common.tags: memo.layout-list" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitemcheckbox")).not.toBeInTheDocument();
  });

  it("switches layouts from the menu, closes it, and persists the preference", async () => {
    const onSelect = vi.fn();
    render(
      <MemoryRouter>
        <MemoFilterProvider>
          <TagsSection tagCount={{ a: 2, "a/b": 1 }} scope="home" onSelect={onSelect} />
        </MemoFilterProvider>
      </MemoryRouter>,
    );

    const trigger = screen.getByRole("button", { name: "common.tags: common.more" });
    fireEvent.click(trigger);
    const treeMode = await screen.findByRole("menuitemcheckbox", { name: "common.tree-mode" });
    expect(treeMode).toHaveAttribute("aria-checked", "false");
    fireEvent.click(treeMode);

    expect(screen.getByRole("tree")).toBeInTheDocument();
    expect(localStorage.getItem("tag-view-as-tree")).toBe("true");
    await waitFor(() => expect(screen.queryByRole("menuitemcheckbox")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.click(trigger);
    const checkedTreeMode = await screen.findByRole("menuitemcheckbox", { name: "common.tree-mode" });
    expect(checkedTreeMode).toHaveAttribute("aria-checked", "true");
    fireEvent.click(checkedTreeMode);

    expect(screen.queryByRole("tree")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "#a/b, setting.tags.used-count" })).toBeInTheDocument();
    expect(localStorage.getItem("tag-view-as-tree")).toBe("false");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("reflects an existing tree preference when opening the menu", async () => {
    localStorage.setItem("tag-view-as-tree", "true");
    render(
      <MemoryRouter>
        <MemoFilterProvider>
          <TagsSection tagCount={{ a: 2, "a/b": 1 }} scope="home" />
        </MemoFilterProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("tree")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "common.tags: common.more" }));
    expect(await screen.findByRole("menuitemcheckbox", { name: "common.tree-mode" })).toHaveAttribute("aria-checked", "true");
  });

  it("keeps flat rows on the shared row grammar with a trailing count rail", () => {
    render(
      <MemoryRouter>
        <MemoFilterProvider>
          <TagsSection tagCount={{ alpha: 2, "a/very-long-tag-path": 1 }} scope="home" />
        </MemoFilterProvider>
      </MemoryRouter>,
    );

    const alpha = screen.getByText("alpha");
    const alphaButton = alpha.closest("button") as HTMLButtonElement;
    const path = alpha.parentElement?.parentElement as HTMLSpanElement;
    const count = screen.getByText("2");

    expect(alphaButton).toHaveClass(...SIDEBAR_ROW_BOX_CLASSES.split(" "));
    // The # sits in the same fixed slot the tree uses, so switching modes keeps it in place.
    expect(alphaButton.firstElementChild).toHaveClass(...SIDEBAR_ROW_SLOT_CLASSES.split(" "));
    expect(path).toHaveClass("truncate", "text-start");
    expect(path).not.toContainElement(count);
    expect(count).toHaveClass(...SIDEBAR_ROW_COUNT_RAIL_CLASSES.split(" "));
  });
});
