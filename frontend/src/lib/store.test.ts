import { beforeEach, describe, expect, it } from "vitest";
import type { Edge, Node } from "@xyflow/react";
import { useEditor } from "./store";
import { defaultEdgeData, defaultNodeData, type ShapeNodeData } from "./types";

function mkNode(id: string, x: number, y: number, w = 100, h = 50): Node {
  const data: ShapeNodeData = { ...defaultNodeData("rect"), width: w, height: h, label: id };
  return { id, type: "shape", position: { x, y }, data, style: { width: w, height: h } };
}

function mkEdge(id: string, source: string, target: string): Edge {
  return { id, source, target, type: "custom", data: defaultEdgeData() };
}

function reset() {
  useEditor.setState({
    nodes: [],
    edges: [],
    selected: null,
    selectedIds: [],
    clipboard: null,
    past: [],
    future: [],
    meta: { id: null, name: "test", description: "", saved: true, saving: false, shareToken: "" },
  });
}

beforeEach(reset);

describe("addShapeNode", () => {
  it("appends a node with default data and marks the doc dirty", () => {
    useEditor.getState().addShapeNode("ellipse", { x: 10, y: 20 });
    const { nodes, meta } = useEditor.getState();
    expect(nodes).toHaveLength(1);
    const n = nodes[0];
    expect(n.type).toBe("shape");
    expect(n.position).toEqual({ x: 10, y: 20 });
    expect((n.data as ShapeNodeData).shape).toBe("ellipse");
    expect(meta.saved).toBe(false);
  });

  it("gives the new node a non-empty default label", () => {
    useEditor.getState().addShapeNode("diamond", { x: 0, y: 0 });
    const label = (useEditor.getState().nodes[0].data as ShapeNodeData).label;
    expect(typeof label).toBe("string");
    expect(label.length).toBeGreaterThan(0);
  });
});

describe("onConnect", () => {
  it("creates a custom edge with default data", () => {
    useEditor.getState().onConnect({ source: "a", target: "b", sourceHandle: null, targetHandle: null });
    const { edges } = useEditor.getState();
    expect(edges).toHaveLength(1);
    expect(edges[0].type).toBe("custom");
    expect((edges[0].data as Record<string, unknown>).arrowType).toBe("arrowclosed");
  });
});

describe("removeSelected", () => {
  it("removes selected nodes and their edges", () => {
    useEditor.setState({
      nodes: [mkNode("a", 0, 0), mkNode("b", 200, 0), mkNode("c", 400, 0)],
      edges: [mkEdge("e1", "a", "b"), mkEdge("e2", "b", "c")],
    });
    useEditor.setState({ selectedIds: ["b"], selected: "b" });
    useEditor.getState().removeSelected();
    const { nodes, edges, selectedIds } = useEditor.getState();
    expect(nodes.map((n) => n.id).sort()).toEqual(["a", "c"]);
    expect(edges.map((e) => e.id)).toEqual([]);
    expect(selectedIds).toEqual([]);
  });
});

describe("duplicateSelected", () => {
  it("clones nodes with an offset and duplicates internal edges", () => {
    useEditor.setState({
      nodes: [mkNode("a", 0, 0), mkNode("b", 200, 0)],
      edges: [mkEdge("e1", "a", "b")],
    });
    useEditor.setState({ selectedIds: ["a", "b"] });
    useEditor.getState().duplicateSelected();
    const { nodes, edges } = useEditor.getState();
    expect(nodes).toHaveLength(4);
    expect(edges).toHaveLength(2);
    const clone = nodes.find((n) => n.id !== "a" && n.id !== "b")!;
    expect(clone.position.x).toBeGreaterThanOrEqual(40);
  });
});

describe("undo / redo", () => {
  it("restores the previous state", () => {
    const store = useEditor.getState();
    store.addShapeNode("rect", { x: 0, y: 0 });
    expect(useEditor.getState().nodes).toHaveLength(1);
    useEditor.getState().undo();
    expect(useEditor.getState().nodes).toHaveLength(0);
    useEditor.getState().redo();
    expect(useEditor.getState().nodes).toHaveLength(1);
  });
});

describe("alignNodes", () => {
  it("aligns left edges to the minimum x", () => {
    useEditor.setState({
      nodes: [mkNode("a", 100, 0, 100, 50), mkNode("b", 300, 100, 100, 50), mkNode("c", 50, 200, 100, 50)],
      selectedIds: ["a", "b", "c"],
    });
    useEditor.getState().alignNodes("left");
    const xs = useEditor.getState().nodes.map((n) => n.position.x);
    expect(new Set(xs)).toEqual(new Set([50]));
  });

  it("does nothing with fewer than two selected nodes", () => {
    useEditor.setState({ nodes: [mkNode("a", 100, 0)], selectedIds: ["a"] });
    useEditor.getState().alignNodes("left");
    expect(useEditor.getState().nodes[0].position.x).toBe(100);
  });
});

describe("distributeNodes", () => {
  it("spaces three nodes evenly along the horizontal axis", () => {
    useEditor.setState({
      nodes: [mkNode("a", 0, 0, 100, 50), mkNode("b", 50, 0, 100, 50), mkNode("c", 300, 0, 100, 50)],
      selectedIds: ["a", "b", "c"],
    });
    useEditor.getState().distributeNodes("horizontal");
    const byId = Object.fromEntries(useEditor.getState().nodes.map((n) => [n.id, n.position.x]));
    // centers should be 50, 200, 350 => x = 0, 150, 300
    expect(byId.a).toBeCloseTo(0);
    expect(byId.b).toBeCloseTo(150);
    expect(byId.c).toBeCloseTo(300);
  });
});

describe("updateManyNodes", () => {
  it("applies a patch to all given nodes", () => {
    useEditor.setState({ nodes: [mkNode("a", 0, 0), mkNode("b", 10, 0)] });
    useEditor.getState().updateManyNodes(["a", "b"], { fill: "#ff0000" });
    for (const n of useEditor.getState().nodes) {
      expect((n.data as ShapeNodeData).fill).toBe("#ff0000");
    }
  });
});

describe("loadDoc", () => {
  it("replaces content and clears history", () => {
    useEditor.getState().pushHistory();
    useEditor.getState().loadDoc([mkNode("x", 0, 0)], []);
    const s = useEditor.getState();
    expect(s.nodes).toHaveLength(1);
    expect(s.past).toHaveLength(0);
    expect(s.future).toHaveLength(0);
    expect(s.selectedIds).toEqual([]);
  });
});

describe("grouping", () => {
  it("creates a group node and reparents the selection", () => {
    useEditor.setState({ nodes: [mkNode("a", 0, 0), mkNode("b", 200, 0)], selectedIds: ["a", "b"] });
    useEditor.getState().groupSelected();
    const { nodes } = useEditor.getState();
    const group = nodes.find((n) => n.type === "group");
    expect(group).toBeTruthy();
    expect(nodes[0].type).toBe("group"); // parent must come first
    const a = nodes.find((n) => n.id === "a")!;
    expect(a.parentId).toBe(group!.id);
    expect(a.extent).toBe("parent");
    expect(a.position.x).toBeGreaterThanOrEqual(0);
  });

  it("ungroups and restores absolute positions", () => {
    useEditor.setState({ nodes: [mkNode("a", 0, 0), mkNode("b", 200, 0)], selectedIds: ["a", "b"] });
    useEditor.getState().groupSelected();
    const group = useEditor.getState().nodes.find((n) => n.type === "group")!;
    useEditor.setState({ selectedIds: [group.id] });
    useEditor.getState().ungroupSelected();
    const nodes = useEditor.getState().nodes;
    expect(nodes.find((n) => n.type === "group")).toBeUndefined();
    expect(nodes.find((n) => n.id === "a")!.parentId).toBeUndefined();
  });
});

describe("lock", () => {
  it("marks the node locked and disables dragging/connecting", () => {
    useEditor.setState({ nodes: [mkNode("a", 0, 0)], selectedIds: ["a"], selected: "a" });
    useEditor.getState().setLocked("a", true);
    const n = useEditor.getState().nodes[0];
    expect(n.draggable).toBe(false);
    expect(n.connectable).toBe(false);
    expect((n.data as ShapeNodeData).locked).toBe(true);
  });
});

describe("z-order", () => {
  it("brings a node above the others", () => {
    useEditor.setState({
      nodes: [mkNode("a", 0, 0), mkNode("b", 10, 0), mkNode("c", 20, 0)],
      selectedIds: ["a"],
    });
    useEditor.getState().bringToFront();
    const nodes = useEditor.getState().nodes;
    const a = nodes.find((n) => n.id === "a")!;
    const others = nodes.filter((n) => n.id !== "a");
    expect(a.zIndex ?? 0).toBeGreaterThan(Math.max(...others.map((n) => n.zIndex ?? 0)));
  });

  it("sends a node below the others", () => {
    useEditor.setState({ nodes: [mkNode("a", 0, 0), mkNode("b", 10, 0)], selectedIds: ["b"] });
    useEditor.getState().sendToBack();
    const nodes = useEditor.getState().nodes;
    const b = nodes.find((n) => n.id === "b")!;
    const a = nodes.find((n) => n.id === "a")!;
    expect(b.zIndex ?? 0).toBeLessThan(a.zIndex ?? 0);
  });
});

describe("copy / paste", () => {
  it("pastes a duplicate with an offset", () => {
    useEditor.setState({ nodes: [mkNode("a", 0, 0)], edges: [], selectedIds: ["a"] });
    useEditor.getState().copySelected();
    useEditor.getState().paste();
    const nodes = useEditor.getState().nodes;
    expect(nodes).toHaveLength(2);
    expect(nodes[1].position.x).toBe(40);
  });

  it("does nothing when the clipboard is empty", () => {
    useEditor.setState({ nodes: [mkNode("a", 0, 0)], selectedIds: [] });
    useEditor.getState().paste();
    expect(useEditor.getState().nodes).toHaveLength(1);
  });
});

describe("selectAll", () => {
  it("selects every node and edge", () => {
    useEditor.setState({
      nodes: [mkNode("a", 0, 0), mkNode("b", 10, 0)],
      edges: [mkEdge("e1", "a", "b")],
    });
    useEditor.getState().selectAll();
    expect(useEditor.getState().selectedIds.sort()).toEqual(["a", "b", "e1"]);
  });
});

describe("sequence helpers", () => {
  it("adds participants to the right", () => {
    useEditor.getState().addParticipant();
    useEditor.getState().addParticipant();
    const lifelines = useEditor.getState().nodes.filter((n) => n.type === "lifeline");
    expect(lifelines).toHaveLength(2);
    expect(lifelines[1].position.x).toBeGreaterThan(lifelines[0].position.x);
  });

  it("adds messages on successive rows", () => {
    useEditor.getState().addParticipant();
    useEditor.getState().addParticipant();
    const ids = useEditor
      .getState()
      .nodes.filter((n) => n.type === "lifeline")
      .map((n) => n.id);
    useEditor.getState().addMessage(ids[0], ids[1], "请求");
    useEditor.getState().addMessage(ids[0], ids[1], "再请求");
    const edges = useEditor.getState().edges;
    expect(edges).toHaveLength(2);
    expect(edges[0].sourceHandle).toBe("r0");
    expect(edges[0].targetHandle).toBe("l0");
    expect(edges[1].sourceHandle).toBe("r1");
  });
});

describe("insertFragment", () => {
  it("clones with new ids, remaps edges and applies the delta", () => {
    const fragNodes = [mkNode("a", 0, 0), mkNode("b", 100, 0)];
    const fragEdges = [mkEdge("e", "a", "b")];
    useEditor.getState().insertFragment(fragNodes, fragEdges, { x: 50, y: 60 });
    const { nodes, edges } = useEditor.getState();
    expect(nodes).toHaveLength(2);
    expect(edges).toHaveLength(1);
    expect(nodes[0].id).not.toBe("a");
    expect(edges[0].source).toBe(nodes[0].id);
    expect(edges[0].target).toBe(nodes[1].id);
    expect(nodes[0].position).toEqual({ x: 50, y: 60 });
  });

  it("does nothing for an empty fragment", () => {
    useEditor.getState().insertFragment([], [], { x: 0, y: 0 });
    expect(useEditor.getState().nodes).toHaveLength(0);
  });
});

describe("mind map child / sibling", () => {
  it("spawns a child to the right and connects it from the right handle", () => {
    useEditor.setState({ nodes: [mkNode("root", 0, 0)], edges: [] });
    useEditor.getState().addChildNode("root");
    const { nodes, edges } = useEditor.getState();
    const child = nodes.find((n) => n.id !== "root")!;
    expect(child.position.x).toBeGreaterThan(0);
    expect(edges).toHaveLength(1);
    expect(edges[0].sourceHandle).toBe("r");
    expect(edges[0].targetHandle).toBe("l");
  });

  it("keeps left-branch children on the left", () => {
    // root -> a -> b, with a to the left of root.
    useEditor.setState({
      nodes: [mkNode("root", 0, 0), mkNode("a", -300, 0)],
      edges: [mkEdge("e1", "root", "a")],
    });
    useEditor.getState().addChildNode("a");
    const { nodes, edges } = useEditor.getState();
    const child = nodes.find((n) => n.id !== "root" && n.id !== "a")!;
    expect(child.position.x).toBeLessThan(-300);
    const edge = edges.find((e) => e.target === child.id)!;
    expect(edge.sourceHandle).toBe("l");
    expect(edge.targetHandle).toBe("r");
  });

  it("connects a sibling from the side, not from the top", () => {
    useEditor.setState({
      nodes: [mkNode("root", 0, 0), mkNode("a", 300, 0)],
      edges: [mkEdge("e1", "root", "a")],
    });
    useEditor.getState().addSiblingNode("a");
    const { edges } = useEditor.getState();
    const edge = edges.find((e) => e.target !== "a")!;
    expect(edge.source).toBe("root");
    expect(edge.sourceHandle).toBe("r");
    expect(edge.targetHandle).toBe("l");
  });

  it("hangs a root sibling below with bottom/top handles", () => {
    useEditor.setState({ nodes: [mkNode("root", 0, 0)], edges: [] });
    useEditor.getState().addSiblingNode("root");
    const edge = useEditor.getState().edges[0];
    expect(edge.source).toBe("root");
    expect(edge.sourceHandle).toBe("b");
    expect(edge.targetHandle).toBe("t");
  });
});

describe("history coalescing", () => {
  // Start from a clean, un-coalesced history state regardless of test order.
  function fresh(key: string) {
    useEditor.setState({ nodes: [mkNode("a", 0, 0)], edges: [], selectedIds: [], past: [], future: [] });
    useEditor.getState().pushHistory(key);
    useEditor.setState({ past: [] });
  }

  it("merges rapid edits to the same field into a single undo step", () => {
    fresh("coalesce-setup-1");
    const s = useEditor.getState();
    s.updateNodeData("a", { label: "h" });
    s.updateNodeData("a", { label: "he" });
    s.updateNodeData("a", { label: "hel" });
    expect(useEditor.getState().past).toHaveLength(1);
    useEditor.getState().undo();
    expect((useEditor.getState().nodes[0].data as ShapeNodeData).label).toBe("a");
  });

  it("starts a new undo step when a different field changes", () => {
    fresh("coalesce-setup-2");
    const s = useEditor.getState();
    s.updateNodeData("a", { label: "one" });
    s.updateNodeData("a", { fill: "#123456" });
    expect(useEditor.getState().past).toHaveLength(2);
  });

  it("does not coalesce consecutive multi-node patches of different selections", () => {
    fresh("coalesce-setup-3");
    useEditor.setState({ nodes: [mkNode("a", 0, 0), mkNode("b", 100, 0)] });
    const s = useEditor.getState();
    s.updateManyNodes(["a"], { fill: "#111111" });
    s.updateManyNodes(["a", "b"], { fill: "#222222" });
    expect(useEditor.getState().past).toHaveLength(2);
  });
});
