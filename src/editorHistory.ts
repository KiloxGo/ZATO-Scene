import { useCallback, useMemo, useReducer, useRef } from "react";
import type { SetStateAction } from "react";
import { createProject, createScene, DEFAULT_EPISODE } from "./model";
import type { EpisodeState, Mode, Scene, StoryProject } from "./model";
import { referencedAssetIds } from "./projectBundle";

export type EditorState = {
  project: StoryProject;
  draftScene: Scene;
  episode: EpisodeState;
  activeSceneId: string;
  mode: Mode;
};
type History = { present: EditorState; past: EditorState[]; future: EditorState[]; group?: Element | null; time: number };
type Action =
  | { type: "update"; update: (state: EditorState) => EditorState; record: boolean; group: Element | null; time: number }
  | { type: "restore"; state: EditorState }
  | { type: "undo" }
  | { type: "redo" };

export function restoreEditor(project: StoryProject, episode = DEFAULT_EPISODE): EditorState {
  const { workspace, ...content } = project;
  const draftScene = workspace?.draftScene ?? createScene(1);
  const entry = project.scenes.find((scene) => scene.id === workspace?.activeSceneId) ?? project.scenes[0];
  const activeSceneId = workspace?.activeSceneId === draftScene.id ? draftScene.id : entry?.id ?? draftScene.id;
  return {
    project: content, draftScene, activeSceneId,
    episode: workspace?.episode ?? entry?.episode ?? episode,
    mode: workspace?.mode ?? (entry?.entryType === "scene" ? "dialogue" : "episode"),
  };
}

export function editorSnapshot(state: EditorState): StoryProject {
  const { project, ...workspace } = state;
  return { ...project, workspace };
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
  if (!action.record) return { ...state, present, group: null, time: 0 };
  const coalesced = action.group && action.group === state.group && action.time - state.time < 900;
  return {
    present,
    past: coalesced ? state.past : [...state.past.slice(-59), state.present],
    future: [], group: action.group, time: action.time,
  };
}

export function useEditorHistory(initialEpisode: () => EpisodeState) {
  const [history, dispatch] = useReducer(historyReducer, undefined, () => ({
    present: restoreEditor(createProject(), initialEpisode()), past: [], future: [], time: 0,
  }));
  const initialRef = useRef(history.present.episode);
  const update = useCallback(<K extends keyof EditorState>(key: K, value: SetStateAction<EditorState[K]>, record = true) => {
    const focused = document.activeElement;
    dispatch({ type: "update", record, time: Date.now(),
      group: focused?.matches("input, textarea") ? focused : null,
      update: (current) => ({ ...current, [key]: typeof value === "function"
        ? (value as (previous: EditorState[K]) => EditorState[K])(current[key]) : value }),
    });
  }, []);
  const setProject = useCallback((value: SetStateAction<StoryProject>) => update("project", value), [update]);
  const setDraftScene = useCallback((value: SetStateAction<Scene>) => update("draftScene", value), [update]);
  const setEpisode = useCallback((value: SetStateAction<EpisodeState>) => update("episode", value, false), [update]);
  const setActiveSceneId = useCallback((value: SetStateAction<string>) => update("activeSceneId", value, false), [update]);
  const setMode = useCallback((value: SetStateAction<Mode>) => update("mode", value, false), [update]);
  const restore = useCallback((project: StoryProject) => dispatch({ type: "restore", state: restoreEditor(project, initialRef.current) }), []);
  const edit = useCallback((updater: (state: EditorState) => EditorState) => {
    const focused = document.activeElement;
    dispatch({ type: "update", record: true, update: updater, time: Date.now(), group: focused?.matches("input, textarea") ? focused : null });
  }, []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const protectedAssetIds = useMemo(() => new Set(
    [...history.past, history.present, ...history.future].flatMap((state) => [...referencedAssetIds(editorSnapshot(state))]),
  ), [history]);
  return { state: history.present, setProject, setDraftScene, setEpisode, setActiveSceneId, setMode,
    restore, edit, undo, redo, protectedAssetIds, canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}
