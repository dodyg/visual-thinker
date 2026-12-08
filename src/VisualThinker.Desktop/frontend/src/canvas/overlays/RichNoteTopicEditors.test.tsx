import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import type { Measurer } from "@/geometry/text";
import { emptyDocState } from "@/model/defaults";
import type { MindMapItem, StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { addMindMap, addTopicAndEdit, setTopicLabel } from "@/store/actions/mindmap";
import { addSticky } from "@/store/actions/sticky";
import { useUiStore } from "@/store/uiStore";
import { StickyEditor } from "./StickyEditor";
import { TopicEditor } from "./TopicEditor";

const fake: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };
const note = (id: string) => useBoardStore.getState().doc.items[id] as StickyItem;
const map = (id: string) => useBoardStore.getState().doc.items[id] as MindMapItem;

beforeEach(() => {
  setMeasurerForTests(fake);
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ selection: new Set(), editing: null, editSeed: null, tool: "select" });
});
afterEach(cleanup);

describe("rich text in sticky notes", () => {
  test("input keeps bold, italic and links as runs; the editor opens with the formatted label", () => {
    const id = addSticky(0, 0);
    useUiStore.getState().startEditing(id);
    const view = render(<StickyEditor item={note(id)} />);
    const editor = screen.getByTestId("text-editor");
    expect(editor.getAttribute("contenteditable")).toBe("true");
    editor.innerHTML = 'a <b>bold</b> <i>it</i> <a href="https://a.io/">go</a>';
    fireEvent.input(editor);
    const label = note(id).label;
    expect(label).toEqual([
      { t: "a " },
      { t: "bold", b: true },
      { t: " " },
      { t: "it", i: true },
      { t: " " },
      { t: "go", href: "https://a.io/" },
    ]);
    fireEvent.keyDown(editor, { key: "Escape" });
    view.unmount();

    useUiStore.getState().startEditing(id);
    render(<StickyEditor item={note(id)} />);
    expect(screen.getByTestId("text-editor").querySelector("b")?.textContent).toBe("bold");
    expect(screen.getByTestId("text-editor").querySelector("a")?.getAttribute("href")).toBe("https://a.io/");
  });

  test("Ctrl+B, Ctrl+I, Ctrl+Shift+X format through execCommand and Ctrl+K opens the link box", () => {
    const id = addSticky(0, 0);
    useUiStore.getState().startEditing(id);
    render(<StickyEditor item={note(id)} />);
    const editor = screen.getByTestId("text-editor");
    const exec = vi.fn<(command: string) => boolean>(() => true);
    document.execCommand = exec as typeof document.execCommand;
    fireEvent.keyDown(editor, { key: "b", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "i", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "X", ctrlKey: true, shiftKey: true });
    expect(exec.mock.calls.map((c) => c[0])).toEqual(["bold", "italic", "strikeThrough"]);
    fireEvent.keyDown(editor, { key: "k", ctrlKey: true });
    expect(screen.getByTestId("link-input")).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("link-input"), { key: "Escape" });
    fireEvent.keyDown(editor, { key: "Escape" });
  });

  test("Enter inserts a line break instead of ending the edit", () => {
    const id = addSticky(0, 0);
    useUiStore.getState().startEditing(id);
    render(<StickyEditor item={note(id)} />);
    const exec = vi.fn<(command: string) => boolean>(() => true);
    document.execCommand = exec as typeof document.execCommand;
    fireEvent.keyDown(screen.getByTestId("text-editor"), { key: "Enter" });
    expect(exec.mock.calls.map((c) => c[0])).toEqual(["insertLineBreak"]);
    expect(useUiStore.getState().editing).toBe(id);
    fireEvent.keyDown(screen.getByTestId("text-editor"), { key: "Escape" });
  });

  test("pasted HTML is reduced to b, i, s and http(s) links", () => {
    const id = addSticky(0, 0);
    useUiStore.getState().startEditing(id);
    render(<StickyEditor item={note(id)} />);
    const exec = vi.fn<(command: string, ui?: boolean, value?: string) => boolean>(() => true);
    document.execCommand = exec as typeof document.execCommand;
    fireEvent.paste(screen.getByTestId("text-editor"), {
      clipboardData: {
        getData: (type: string) =>
          type === "text/html" ? '<b>x</b><script>1</script><a href="javascript:alert(1)">y</a>' : "",
      },
    });
    expect(exec).toHaveBeenCalledWith("insertHTML", false, "<b>x</b>y");
    fireEvent.keyDown(screen.getByTestId("text-editor"), { key: "Escape" });
  });
});

describe("rich text in topics", () => {
  test("input keeps runs on the topic's label, and Alt+Enter adds a line break", () => {
    const { mapId, rootId } = addMindMap(0, 0, "Root");
    useUiStore.getState().setEditing(`${mapId}:${rootId}`);
    render(<TopicEditor map={map(mapId)} topicId={rootId} w={160} h={40} />);
    const editor = screen.getByTestId("text-editor");
    expect(editor.getAttribute("contenteditable")).toBe("true");
    editor.innerHTML = '<b>Big</b> idea <a href="https://a.io/">link</a>';
    fireEvent.input(editor);
    expect(map(mapId).topics[rootId]!.label).toEqual([
      { t: "Big", b: true },
      { t: " idea " },
      { t: "link", href: "https://a.io/" },
    ]);
    const exec = vi.fn<(command: string) => boolean>(() => true);
    document.execCommand = exec as typeof document.execCommand;
    fireEvent.keyDown(editor, { key: "Enter", altKey: true });
    fireEvent.keyDown(editor, { key: "b", ctrlKey: true });
    expect(exec.mock.calls.map((c) => c[0])).toEqual(["insertLineBreak", "bold"]);
    fireEvent.keyDown(editor, { key: "Escape" });
  });

  test("Escape on a just-added empty topic deletes it and leaves no undo step", () => {
    const { mapId, rootId } = addMindMap(0, 0, "Root");
    const before = useBoardStore.getState().past.length;
    const id = addTopicAndEdit(mapId, rootId, "child")!;
    expect(Object.keys(map(mapId).topics)).toHaveLength(2);
    render(<TopicEditor map={map(mapId)} topicId={id} w={160} h={40} />);
    fireEvent.keyDown(screen.getByTestId("text-editor"), { key: "Escape" });
    expect(Object.keys(map(mapId).topics)).toEqual([rootId]);
    expect(useBoardStore.getState().past.length).toBe(before);
    expect(useUiStore.getState().editing).toBeNull();
  });

  test("opens with the formatted label", () => {
    const { mapId, rootId } = addMindMap(0, 0, "Root");
    setTopicLabel(mapId, rootId, [{ t: "Hi ", i: true }, { t: "there" }]);
    render(<TopicEditor map={map(mapId)} topicId={rootId} w={160} h={40} />);
    expect(screen.getByTestId("text-editor").querySelector("i")?.textContent).toBe("Hi ");
    fireEvent.keyDown(screen.getByTestId("text-editor"), { key: "Escape" });
  });
});
