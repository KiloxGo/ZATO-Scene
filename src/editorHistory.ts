import { useCallback, useMemo, useReducer } from "react";
import { createProject, normalizeProject } from "./model";
import type { Scene, StoryProject } from "./model";
import { referencedAssetIds } from "./projectBundle";

/** The whole work is one script; the only other thing to remember is where the writer is. */
export type EditorState = { project: StoryProject; activeSceneId: string };
type History = { present: EditorState; past: EditorState[]; future: EditorState[]; group?: Element | null; time: number };
type Action =
  | { type: "update"; update: (state: EditorState) => EditorState; record: boolean; group: Element | null; time: number }
  | { type: "restore"; state: EditorState }
  | { type: "undo" }
  | { type: "redo" };

export function restoreEditor(project: StoryProject): EditorState {
  const { workspace, ...content } = normalizeProject(project);
  return { project: content, activeSceneId: workspace!.activeSceneId };
}

export function editorSnapshot({ project, activeSceneId }: EditorState): StoryProject {
  return { ...project, workspace: { activeSceneId } };
}

export function historyReducer(state: History, action: Action): History {
  if (action.type === "restore") return { present: action.state, past: [], future: [], time: 0 };
  if (action.type === "undo") {
    const previous = state.past.at(-1);
    return previous ? { present: previous, past: state.past.slice(0, -1), future: [state.present, ...state.future], time: 0 } : state;
  }
  if (action.type === "redo") {
    const next = state.future[0];
    return next ? { present: next, past: [...state.past, state.present], future: state.future.slice(1), time: 0 } : state;
  }
  const present = action.update(state.present);
  if (present === state.present) return state;
  if (!action.record) return { ...state, present, group: null, time: 0 };
  const coalesced = action.group && action.group === state.group && action.time - state.time < 900;
  return {
    present,
    past: coalesced ? state.past : [...state.past.slice(-59), state.present],
    future: [], group: action.group, time: action.time,
  };
}

export function useEditorHistory() {
  const [history, dispatch] = useReducer(historyReducer, undefined, () => ({
    present: restoreEditor(createProject()), past: [], future: [], time: 0,
  }));
  // Typing and slider moves group into one step; discrete edits (splitting,
  // pasting, choosing) are always their own.
  const edit = useCallback((update: (state: EditorState) => EditorState, discrete = false) => {
    const focused = document.activeElement;
    dispatch({ type: "update", record: true, update, time: Date.now(), group: !discrete && focused?.matches("input, textarea") ? focused : null });
  }, []);
  const editScenes = useCallback((update: (scenes: Scene[]) => Scene[], discrete = false) => {
    edit((current) => ({ ...current, project: { ...current.project, scenes: update(current.project.scenes) } }), discrete);
  }, [edit]);
  const editScene = useCallback((sceneId: string, update: (scene: Scene) => Scene, discrete = false) => {
    // Untouched scenes keep their identity, so only the edited one renders again.
    editScenes((scenes) => scenes.map((scene) => scene.id === sceneId ? update(scene) : scene), discrete);
  }, [editScenes]);
  const setActiveSceneId = useCallback((activeSceneId: string) => dispatch({ type: "update", record: false, group: null, time: 0,
    update: (current) => current.activeSceneId === activeSceneId ? current : { ...current, activeSceneId } }), []);
  const restore = useCallback((project: StoryProject) => dispatch({ type: "restore", state: restoreEditor(project) }), []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const protectedAssetIds = useMemo(() => new Set(
    [...history.past, history.present, ...history.future].flatMap((state) => [...referencedAssetIds(state.project)]),
  ), [history]);
  return { state: history.present, edit, editScenes, editScene, setActiveSceneId,
    restore, undo, redo, protectedAssetIds, canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}
