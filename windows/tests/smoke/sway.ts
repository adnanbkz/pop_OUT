import type { Area } from './tools.ts';

/** A window, from what `swaymsg -t get_tree` says. */
export interface SwayWindow extends Area {
  /** The app id of a Wayland window, or the class of an X11 one. */
  app: string;
  title: string;
  focused: boolean;
  visible: boolean;
}

interface Node {
  name?: string | null;
  app_id?: string | null;
  window_properties?: { class?: string };
  pid?: number;
  rect?: Partial<Area>;
  focused?: boolean;
  visible?: boolean;
  nodes?: Node[];
  floating_nodes?: Node[];
}

/** Every window in the tree: screens hold desktops, and those hold windows, one inside another. */
export function windowsIn(node: Node): SwayWindow[] {
  const inside = [...(node.nodes ?? []), ...(node.floating_nodes ?? [])].flatMap(windowsIn);
  if (node.pid === undefined) return inside;
  return [{
    app: node.app_id ?? node.window_properties?.class ?? '',
    title: node.name ?? '',
    x: node.rect?.x ?? 0,
    y: node.rect?.y ?? 0,
    width: node.rect?.width ?? 0,
    height: node.rect?.height ?? 0,
    focused: node.focused === true,
    visible: node.visible === true,
  }, ...inside];
}
